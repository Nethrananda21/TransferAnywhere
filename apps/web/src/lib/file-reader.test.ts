import { describe, expect, it } from "vitest";
import { FileWindowReader, type FileSliceSource } from "./file-reader.js";

function byteRange(size: number): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(size);
  for (let index = 0; index < size; index += 1) bytes[index] = index;
  return bytes;
}

describe("FileWindowReader", () => {
  it("reads the requested range in ordered bounded windows", async () => {
    const reader = new FileWindowReader(new Blob([byteRange(11)]), 2, 4, 10);
    const windows = [];

    for (let window = await reader.next(); window; window = await reader.next()) {
      windows.push({
        start: window.start,
        bytes: [...new Uint8Array(window.buffer)],
      });
    }

    expect(windows).toEqual([
      { start: 2, bytes: [2, 3, 4, 5] },
      { start: 6, bytes: [6, 7, 8, 9] },
    ]);
  });

  it("prefetches exactly one window instead of growing memory with the file", async () => {
    let reads = 0;
    const source: FileSliceSource = {
      size: 12,
      slice(start = 0, end = 12) {
        reads += 1;
        return new Blob([byteRange(12).slice(start, end)]);
      },
    };
    const reader = new FileWindowReader(source, 0, 4);

    expect(reads).toBe(1);
    await reader.next();
    expect(reads).toBe(2);
    await reader.next();
    expect(reads).toBe(3);
    await reader.next();
    expect(reads).toBe(3);
    expect(await reader.next()).toBeUndefined();
  });
});
