import { createSHA256, type IHasher } from 'hash-wasm';

const hashers = new Map<string, IHasher>();

self.addEventListener('message', (event: MessageEvent<{
  id: number;
  action: string;
  fileId: string;
  chunk?: ArrayBuffer;
  byteOffset?: number;
  byteLength?: number;
}>) => {
  void (async () => {
    const { id, action, fileId, chunk, byteOffset = 0, byteLength = chunk?.byteLength ?? 0 } = event.data;
    try {
      if (action === 'init') {
        const hasher = await createSHA256();
        hasher.init();
        hashers.set(fileId, hasher);
        self.postMessage({ id, ok: true });
      } else if (action === 'update' && chunk) {
        const hasher = hashers.get(fileId);
        if (!hasher) throw new Error('Hasher is not initialized');
        hasher.update(new Uint8Array(chunk, byteOffset, byteLength));
        self.postMessage({ id, ok: true });
      } else if (action === 'digest') {
        const hasher = hashers.get(fileId);
        if (!hasher) throw new Error('Hasher is not initialized');
        const digest = hasher.digest('hex');
        hashers.delete(fileId);
        self.postMessage({ id, ok: true, digest });
      }
    } catch (error) {
      self.postMessage({ id, ok: false, error: error instanceof Error ? error.message : 'Hashing failed' });
    }
  })();
});
