export type FileSliceSource = {
  readonly size: number;
  slice(start?: number, end?: number): { arrayBuffer(): Promise<ArrayBuffer> };
};

export type FileReadWindow = {
  start: number;
  buffer: ArrayBuffer;
};

/**
 * Reads a file sequentially in bounded windows and keeps at most one window
 * prefetched. WebRTC messages can then be cut from the in-memory window without
 * making a storage/provider request for every message.
 */
export class FileWindowReader {
  private cursor: number;
  private pending: Promise<FileReadWindow> | undefined;

  constructor(
    private readonly source: FileSliceSource,
    start: number,
    private readonly windowSize: number,
    private readonly end = source.size,
  ) {
    this.cursor = Math.min(Math.max(0, start), end);
    this.pending = this.queueNext();
  }

  async next(): Promise<FileReadWindow | undefined> {
    const current = this.pending;
    if (!current) return undefined;
    const window = await current;
    this.pending = this.queueNext();
    return window;
  }

  private queueNext(): Promise<FileReadWindow> | undefined {
    if (this.cursor >= this.end) return undefined;
    const start = this.cursor;
    const end = Math.min(start + Math.max(1, this.windowSize), this.end);
    this.cursor = end;
    return this.source
      .slice(start, end)
      .arrayBuffer()
      .then((buffer) => ({ start, buffer }));
  }
}
