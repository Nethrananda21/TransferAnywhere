type WorkerReply = {
  id: number;
  ok: boolean;
  digest?: string;
  state?: ArrayBuffer;
  error?: string;
};

type WorkerResult = Pick<WorkerReply, "digest" | "state">;

type HashUpdateTarget = Pick<HashClient, "enqueueUpdate">;

type HashBatch = {
  buffer: ArrayBuffer;
  bytes: Uint8Array;
  length: number;
};

/**
 * Coalesces small, contiguous receive frames before handing them to the hash
 * worker. This preserves streaming SHA-256 while reducing cross-thread message
 * traffic on phones. At most one bounded partial batch is retained per file.
 */
export class HashBatcher {
  private readonly batches = new Map<string, HashBatch>();

  constructor(
    private readonly target: HashUpdateTarget,
    private readonly batchBytes: number,
    private readonly maximumPending: number,
  ) {
    if (!Number.isSafeInteger(batchBytes) || batchBytes <= 0)
      throw new Error("Hash batch size must be a positive integer");
  }

  async append(fileId: string, chunk: Uint8Array): Promise<void> {
    let sourceOffset = 0;
    while (sourceOffset < chunk.byteLength) {
      let batch = this.batches.get(fileId);
      if (!batch) {
        const buffer = new ArrayBuffer(this.batchBytes);
        batch = { buffer, bytes: new Uint8Array(buffer), length: 0 };
        this.batches.set(fileId, batch);
      }
      const length = Math.min(
        chunk.byteLength - sourceOffset,
        batch.bytes.byteLength - batch.length,
      );
      batch.bytes.set(
        chunk.subarray(sourceOffset, sourceOffset + length),
        batch.length,
      );
      batch.length += length;
      sourceOffset += length;
      if (batch.length === batch.bytes.byteLength) await this.flush(fileId);
    }
  }

  async flush(fileId: string): Promise<void> {
    const batch = this.batches.get(fileId);
    if (!batch || batch.length === 0) return;
    this.batches.delete(fileId);
    const buffer =
      batch.length === batch.bytes.byteLength
        ? batch.buffer
        : batch.buffer.slice(0, batch.length);
    await this.target.enqueueUpdate(
      fileId,
      buffer,
      0,
      batch.length,
      this.maximumPending,
    );
  }

  reset(fileId: string): void {
    this.batches.delete(fileId);
  }
}

export class HashClient {
  private readonly worker: Worker;
  private readonly pending = new Map<
    number,
    {
      resolve: (value: WorkerResult) => void;
      reject: (reason: Error) => void;
    }
  >();
  private readonly pendingUpdates = new Map<string, Set<Promise<void>>>();
  private readonly updateErrors = new Map<string, Error>();
  private nextId = 1;

  constructor(worker?: Worker) {
    this.worker =
      worker ??
      new Worker(new URL("./hash.worker.ts", import.meta.url), {
        type: "module",
      });
    this.worker.addEventListener(
      "message",
      (event: MessageEvent<WorkerReply>) => {
        const request = this.pending.get(event.data.id);
        if (!request) return;
        this.pending.delete(event.data.id);
        if (event.data.ok) {
          const result: WorkerResult = {};
          if (event.data.digest !== undefined)
            result.digest = event.data.digest;
          if (event.data.state !== undefined) result.state = event.data.state;
          request.resolve(result);
        } else request.reject(new Error(event.data.error ?? "Hashing failed"));
      },
    );
    this.worker.addEventListener("error", (event) =>
      this.failPending(new Error(event.message || "Hash worker failed")),
    );
    this.worker.addEventListener("messageerror", () =>
      this.failPending(new Error("Hash worker returned an invalid message")),
    );
  }

  async init(fileId: string): Promise<void> {
    await this.flush(fileId);
    this.updateErrors.delete(fileId);
    await this.request("init", fileId);
  }

  async restore(fileId: string, state: Uint8Array): Promise<void> {
    await this.flush(fileId);
    this.updateErrors.delete(fileId);
    const buffer = state.slice().buffer as ArrayBuffer;
    await this.request("restore", fileId, buffer, 0, buffer.byteLength);
  }

  async update(
    fileId: string,
    chunk: ArrayBuffer,
    byteOffset = 0,
    byteLength = chunk.byteLength,
  ): Promise<void> {
    await this.request("update", fileId, chunk, byteOffset, byteLength);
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
    onCheckpoint?: (state: Uint8Array) => void,
  ): Promise<void> {
    let updates = this.pendingUpdates.get(fileId);
    if (!updates) {
      updates = new Set();
      this.pendingUpdates.set(fileId, updates);
    }
    const update = this.request(
      "update",
      fileId,
      chunk,
      byteOffset,
      byteLength,
      Boolean(onCheckpoint),
    ).then((result) => {
      if (result.state) onCheckpoint?.(new Uint8Array(result.state));
    });
    updates.add(update);
    void update.then(
      () => this.removeUpdate(fileId, update),
      (error: unknown) => {
        this.updateErrors.set(
          fileId,
          error instanceof Error ? error : new Error("Hashing failed"),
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
    return (await this.request("digest", fileId)).digest ?? "";
  }

  close(): void {
    this.failPending(new Error("Hash worker closed"));
    this.worker.terminate();
  }

  private failPending(error: Error): void {
    for (const request of this.pending.values()) request.reject(error);
    this.pending.clear();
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
    saveState = false,
  ): Promise<WorkerResult> {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      const payload =
        chunk !== undefined
          ? {
              id,
              action,
              fileId,
              chunk,
              byteOffset,
              byteLength,
              saveState,
            }
          : { id, action, fileId };
      this.worker.postMessage(payload, chunk !== undefined ? [chunk] : []);
    });
  }
}
