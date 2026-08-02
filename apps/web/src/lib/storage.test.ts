import { afterEach, describe, expect, it, vi } from "vitest";
import type { TransferFile } from "@transfer/protocol";
import {
  cleanupStaleTransfers,
  createReceiveSink,
  safeName,
  StreamingDownloadSink,
  TransactionalSink,
} from "./storage.js";

afterEach(() => vi.unstubAllGlobals());

class MemoryFileHandle {
  readonly kind = "file" as const;
  data = new Uint8Array();
  readonly truncateCalls: number[] = [];

  constructor(readonly name: string) {}

  async createWritable(): Promise<FileSystemWritableFileStream> {
    let position = 0;
    const writeChunk = (chunk: ArrayBuffer | ArrayBufferView) => {
      const source =
        chunk instanceof ArrayBuffer
          ? new Uint8Array(chunk)
          : new Uint8Array(chunk.buffer, chunk.byteOffset, chunk.byteLength);
      const required = position + source.byteLength;
      if (required > this.data.byteLength) {
        const expanded = new Uint8Array(required);
        expanded.set(this.data);
        this.data = expanded;
      }
      this.data.set(source, position);
      position += source.byteLength;
    };
    const writable = new WritableStream<Uint8Array>({
      write: (chunk) => writeChunk(chunk),
    }) as FileSystemWritableFileStream;
    writable.write = async (chunk) => {
      if (typeof chunk === "string" || chunk instanceof Blob)
        writeChunk(await new Response(chunk).arrayBuffer());
      else if (chunk instanceof ArrayBuffer || ArrayBuffer.isView(chunk))
        writeChunk(chunk);
    };
    writable.seek = async (next) => {
      position = next;
    };
    writable.truncate = async (size) => {
      this.truncateCalls.push(size);
      this.data = this.data.slice(0, size);
      position = Math.min(position, size);
    };
    return writable;
  }

  async getFile(): Promise<File> {
    return new File([this.data], this.name);
  }
}

class MemoryDirectory {
  readonly kind = "directory" as const;
  readonly files = new Map<string, MemoryFileHandle>();
  readonly directories = new Map<string, MemoryDirectory>();

  constructor(readonly name: string) {}

  async getFileHandle(
    name: string,
    options?: { create?: boolean },
  ): Promise<FileSystemFileHandle> {
    let handle = this.files.get(name);
    if (!handle && options?.create) {
      handle = new MemoryFileHandle(name);
      this.files.set(name, handle);
    }
    if (!handle) throw new DOMException("Missing file", "NotFoundError");
    return handle as unknown as FileSystemFileHandle;
  }

  async getDirectoryHandle(
    name: string,
    options?: { create?: boolean },
  ): Promise<FileSystemDirectoryHandle> {
    let handle = this.directories.get(name);
    if (!handle && options?.create) {
      handle = new MemoryDirectory(name);
      this.directories.set(name, handle);
    }
    if (!handle) throw new DOMException("Missing directory", "NotFoundError");
    return handle as unknown as FileSystemDirectoryHandle;
  }

  async removeEntry(name: string): Promise<void> {
    if (!this.files.delete(name) && !this.directories.delete(name))
      throw new DOMException("Missing entry", "NotFoundError");
  }

  async *entries(): AsyncIterableIterator<[string, FileSystemHandle]> {
    for (const entry of this.files)
      yield entry as unknown as [string, FileSystemHandle];
    for (const entry of this.directories)
      yield entry as unknown as [string, FileSystemHandle];
  }
}

const transferFile: TransferFile = {
  id: "file-1",
  name: "report.bin",
  size: 8,
  type: "application/octet-stream",
  lastModified: 0,
};

describe("TransactionalSink", () => {
  it("never creates a user-visible file for an incomplete transfer and removes staging on abort", async () => {
    const root = new MemoryDirectory("root");
    const destination = new MemoryDirectory("downloads");
    const sink = new TransactionalSink(
      "partial-transfer",
      destination as unknown as FileSystemDirectoryHandle,
      async () => root as unknown as FileSystemDirectoryHandle,
    );

    await sink.open(transferFile, 0);
    expect(
      root.directories
        .get("transfer-partial-transfer")
        ?.files.get(`${transferFile.id}-${transferFile.name}`)?.truncateCalls,
    ).toEqual([transferFile.size]);
    await sink.write(transferFile.id, new Uint8Array([1, 2, 3, 4]).buffer);

    expect(destination.files.size).toBe(0);
    expect(
      root.directories
        .get("transfer-partial-transfer")
        ?.files.has(`${transferFile.id}-${transferFile.name}`),
    ).toBe(true);

    await sink.abort();

    expect(destination.files.size).toBe(0);
    expect(root.directories.has("transfer-partial-transfer")).toBe(false);
  });

  it("publishes the exact file only after the complete staged file is closed", async () => {
    const root = new MemoryDirectory("root");
    const destination = new MemoryDirectory("downloads");
    const sink = new TransactionalSink(
      "complete-transfer",
      destination as unknown as FileSystemDirectoryHandle,
      async () => root as unknown as FileSystemDirectoryHandle,
    );
    const contents = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]);

    await sink.open(transferFile, 0);
    await sink.write(transferFile.id, contents.buffer);
    expect(destination.files.size).toBe(0);

    const saved = await sink.close(transferFile);
    await sink.finish();

    expect(saved).toEqual({ fileId: transferFile.id, name: transferFile.name });
    expect([...destination.files.get(transferFile.name)!.data]).toEqual([
      ...contents,
    ]);
    expect(root.directories.has("transfer-complete-transfer")).toBe(false);
  });

  it("uses Windows-compatible names for reserved devices and trailing dots", () => {
    expect(safeName("CON.txt")).toBe("_CON.txt");
    expect(safeName("LPT9")).toBe("_LPT9");
    expect(safeName("report. ")).toBe("report");
  });

  it("removes stale staging directories without touching recent transfers", async () => {
    const root = new MemoryDirectory("root");
    const stale = (await root.getDirectoryHandle("transfer-stale", {
      create: true,
    })) as unknown as MemoryDirectory;
    const recent = (await root.getDirectoryHandle("transfer-recent", {
      create: true,
    })) as unknown as MemoryDirectory;
    for (const [directory, updatedAt] of [
      [stale, 1],
      [recent, Date.now()],
    ] as const) {
      const metadata = await directory.getFileHandle(".transfer-meta.json", {
        create: true,
      });
      const stream = await metadata.createWritable();
      await stream.write(JSON.stringify({ updatedAt }));
      await stream.close();
    }

    await cleanupStaleTransfers(
      60_000,
      async () => root as unknown as FileSystemDirectoryHandle,
    );

    expect(root.directories.has("transfer-stale")).toBe(false);
    expect(root.directories.has("transfer-recent")).toBe(true);
  });

  it("continues when the browser cannot estimate temporary storage", async () => {
    vi.stubGlobal("navigator", {
      storage: {
        getDirectory: async () =>
          new MemoryDirectory("root") as unknown as FileSystemDirectoryHandle,
        estimate: async () => {
          throw new DOMException("Unavailable", "NotSupportedError");
        },
        persist: async () => false,
      },
    });

    const result = await createReceiveSink("private-mode", "browser", 1024);

    expect(result.directToFolder).toBe(false);
    expect(result.sink).toBeInstanceOf(TransactionalSink);
  });
});

describe("StreamingDownloadSink", () => {
  it("streams bytes through the download bridge without origin storage", async () => {
    const received: number[] = [];
    const started: { url?: string; name?: string } = {};
    let workerPort: MessagePort | undefined;
    const worker = {
      postMessage: (
        _message: unknown,
        transfer: readonly Transferable[] = [],
      ) => {
        workerPort = transfer[0] as MessagePort;
        workerPort.onmessage = (event: MessageEvent) => {
          const message = event.data as {
            type: string;
            sequence?: number;
            buffer?: ArrayBuffer;
            offset?: number;
            length?: number;
          };
          if (message.type === "chunk" && message.buffer) {
            received.push(
              ...new Uint8Array(message.buffer, message.offset, message.length),
            );
            workerPort?.postMessage({
              type: "ack",
              sequence: message.sequence,
            });
          } else if (message.type === "end") {
            workerPort?.postMessage({ type: "closed" });
          }
        };
        workerPort.start();
        workerPort.postMessage({ type: "prepared" });
      },
    } as unknown as ServiceWorker;
    const sink = new StreamingDownloadSink(
      "stream-test",
      async () => worker,
      (url, name) => {
        started.url = url;
        started.name = name;
        workerPort?.postMessage({ type: "ready" });
      },
    );

    await sink.open(transferFile, 0);
    await sink.write(transferFile.id, new Uint8Array([1, 2, 3, 4]));
    await sink.write(transferFile.id, new Uint8Array([5, 6, 7, 8]));
    const saved = await sink.close(transferFile);

    expect(started.name).toBe(transferFile.name);
    expect(started.url).toContain("/__transfer_download__/");
    expect(received).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(saved).toEqual({ fileId: transferFile.id, name: transferFile.name });
  });
});
