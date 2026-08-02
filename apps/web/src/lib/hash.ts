type WorkerReply = { id: number; ok: boolean; digest?: string; error?: string };

export class HashClient {
  private readonly worker: Worker;
  private readonly pending = new Map<number, { resolve: (value: string | undefined) => void; reject: (reason: Error) => void }>();
  private readonly pendingUpdates = new Map<string, Set<Promise<void>>>();
  private readonly updateErrors = new Map<string, Error>();
  private nextId = 1;

  constructor(worker?: Worker) {
    this.worker = worker ?? new Worker(new URL('./hash.worker.ts', import.meta.url), { type: 'module' });
    this.worker.addEventListener('message', (event: MessageEvent<WorkerReply>) => {
      const request = this.pending.get(event.data.id);
      if (!request) return;
      this.pending.delete(event.data.id);
      if (event.data.ok) request.resolve(event.data.digest);
      else request.reject(new Error(event.data.error ?? 'Hashing failed'));
    });
  }

  async init(fileId: string): Promise<void> {
    await this.flush(fileId);
    this.updateErrors.delete(fileId);
    await this.request('init', fileId);
  }

  async update(fileId: string, chunk: ArrayBuffer, byteOffset = 0, byteLength = chunk.byteLength): Promise<void> {
    await this.request('update', fileId, chunk, byteOffset, byteLength);
  }

  /**
   * Posts hash work immediately but only blocks once the bounded pipeline is
   * full. Worker messages remain ordered, so the digest is identical while
   * avoiding a main-thread round trip for every WebRTC frame.
   */
  async enqueueUpdate(
    fileId: string,
    chunk: ArrayBuffer,
    byteOffset = 0,
    byteLength = chunk.byteLength,
    maximumPending = 8,
  ): Promise<void> {
    let updates = this.pendingUpdates.get(fileId);
    if (!updates) {
      updates = new Set();
      this.pendingUpdates.set(fileId, updates);
    }
    const update = this.request(
      'update',
      fileId,
      chunk,
      byteOffset,
      byteLength,
    ).then(() => undefined);
    updates.add(update);
    void update.then(
      () => this.removeUpdate(fileId, update),
      (error: unknown) => {
        this.updateErrors.set(
          fileId,
          error instanceof Error ? error : new Error('Hashing failed'),
        );
        this.removeUpdate(fileId, update);
      },
    );
    if (updates.size >= Math.max(1, maximumPending)) {
      await Promise.race(updates);
    }
    const error = this.updateErrors.get(fileId);
    if (error) throw error;
  }

  async digest(fileId: string): Promise<string> {
    await this.flush(fileId);
    return (await this.request('digest', fileId)) ?? '';
  }

  close(): void {
    this.worker.terminate();
  }

  private async flush(fileId: string): Promise<void> {
    const updates = this.pendingUpdates.get(fileId);
    if (updates?.size) await Promise.allSettled([...updates]);
    const error = this.updateErrors.get(fileId);
    this.updateErrors.delete(fileId);
    if (error) throw error;
  }

  private removeUpdate(fileId: string, update: Promise<void>): void {
    const updates = this.pendingUpdates.get(fileId);
    if (!updates) return;
    updates.delete(update);
    if (updates.size === 0) this.pendingUpdates.delete(fileId);
  }

  private request(
    action: string,
    fileId: string,
    chunk?: ArrayBuffer,
    byteOffset?: number,
    byteLength?: number,
  ): Promise<string | undefined> {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      const payload = chunk ? { id, action, fileId, chunk, byteOffset, byteLength } : { id, action, fileId };
      this.worker.postMessage(payload, chunk ? [chunk] : []);
    });
  }
}
