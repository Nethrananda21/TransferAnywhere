import { afterEach, describe, expect, it, vi } from "vitest";
import type { TransferFile } from "@transfer/protocol";
import {
  cleanupStaleTransfers,
  createReceiveSink,
  safeName,
  TransactionalSink,
} from "./storage.js";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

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
  it("preserves a safe relative folder path after verification", async () => {
    const root = new MemoryDirectory("root");
    const destination = new MemoryDirectory("downloads");
    const sink = new TransactionalSink(
      "folder-transfer",
      destination as unknown as FileSystemDirectoryHandle,
      async () => root as unknown as FileSystemDirectoryHandle,
    );
    const nestedFile = {
      ...transferFile,
      relativePath: "project/docs/report.bin",
    };

    await sink.open(nestedFile, 0);
    await sink.write(nestedFile.id, new Uint8Array(8));
    const saved = await sink.close(nestedFile);
    await sink.finish();

    expect(saved.name).toBe("project/docs/report.bin");
    expect(
      destination.directories
        .get("project")
        ?.directories.get("docs")
        ?.files.get("report.bin")?.data.byteLength,
    ).toBe(8);
  });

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

  it("never exposes a partially received browser download", async () => {
    const root = new MemoryDirectory("root");
    const file: TransferFile = {
      ...transferFile,
      id: "stopped-browser-file",
      size: 16 * 1024 * 1024,
    };
    const createObjectURL = vi
      .spyOn(URL, "createObjectURL")
      .mockReturnValue("blob:completed-file");
    const sink = new TransactionalSink(
      "stopped-browser-transfer",
      undefined,
      async () => root as unknown as FileSystemDirectoryHandle,
    );

    await sink.open(file, 0);
    await sink.write(file.id, new Uint8Array(12 * 1024 * 1024));

    expect(createObjectURL).not.toHaveBeenCalled();
    await sink.abort();
    expect(createObjectURL).not.toHaveBeenCalled();
    expect(root.directories.has("transfer-stopped-browser-transfer")).toBe(
      false,
    );
  });

  it("exposes a browser download only after all bytes are staged", async () => {
    const root = new MemoryDirectory("root");
    const file: TransferFile = {
      ...transferFile,
      id: "completed-browser-file",
      size: 16 * 1024 * 1024,
    };
    const createObjectURL = vi
      .spyOn(URL, "createObjectURL")
      .mockReturnValue("blob:completed-file");
    const sink = new TransactionalSink(
      "completed-browser-transfer",
      undefined,
      async () => root as unknown as FileSystemDirectoryHandle,
    );

    await sink.open(file, 0);
    await sink.write(file.id, new Uint8Array(file.size));
    expect(createObjectURL).not.toHaveBeenCalled();

    const saved = await sink.close(file);
    expect(createObjectURL).toHaveBeenCalledOnce();
    expect(saved.url).toBe("blob:completed-file");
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

  it("uses transactional staging for browser downloads", async () => {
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

    const result = await createReceiveSink(
      {
        transferId: "8f91e4e2-20e6-49f0-9f89-4c21491d3cb8",
        files: [{ ...transferFile, size: 1024 }],
        totalBytes: 1024,
      },
      "browser",
    );

    expect(result.directToFolder).toBe(false);
    expect(result.sink).toBeInstanceOf(TransactionalSink);
  });

  it("requires a chosen destination for folder manifests", async () => {
    const folderManifest = {
      transferId: "c4021c40-d640-485a-8404-41d42ccc8d9c",
      files: [
        {
          ...transferFile,
          relativePath: "Django/report.bin",
        },
      ],
      totalBytes: transferFile.size,
    };

    await expect(createReceiveSink(folderManifest, "browser")).rejects.toThrow(
      "Choose a destination folder",
    );
  });

  it("creates the selected top-level folder inside the receiver's chosen destination", async () => {
    const root = new MemoryDirectory("private-storage");
    const destination = new MemoryDirectory("chosen-location");
    vi.stubGlobal("window", {
      showDirectoryPicker: vi.fn(async () =>
        Promise.resolve(destination as unknown as FileSystemDirectoryHandle),
      ),
    });
    vi.stubGlobal("navigator", {
      storage: {
        getDirectory: async () => root as unknown as FileSystemDirectoryHandle,
        estimate: async () => ({ quota: 1024, usage: 0 }),
        persist: async () => true,
      },
    });
    const folderFile = {
      ...transferFile,
      relativePath: "Django/app/report.bin",
    };
    const result = await createReceiveSink(
      {
        transferId: "e82d57b2-0638-4dfc-a362-008661094444",
        files: [folderFile],
        totalBytes: folderFile.size,
      },
      "folder",
    );

    await result.sink.open(folderFile, 0);
    await result.sink.write(folderFile.id, new Uint8Array(folderFile.size));
    await result.sink.close(folderFile);
    await result.sink.finish();

    expect(result.directToFolder).toBe(true);
    expect(
      destination.directories
        .get("Django")
        ?.directories.get("app")
        ?.files.get("report.bin")?.data.byteLength,
    ).toBe(folderFile.size);
  });
});
