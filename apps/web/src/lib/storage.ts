import type { TransferFile } from "@transfer/protocol";

export type SavedFile = { fileId: string; name: string; url?: string };

export interface ReceiveSink {
  open(file: TransferFile, offset: number): Promise<void>;
  write(fileId: string, chunk: BufferSource): Promise<void>;
  close(file: TransferFile): Promise<SavedFile>;
  finish(): Promise<void>;
  abort(): Promise<void>;
}

type RootProvider = () => Promise<FileSystemDirectoryHandle>;
type WorkerProvider = () => Promise<ServiceWorker>;
type DownloadStarter = (url: string, name: string) => void;

const STAGING_PREFIX = "transfer-";
const METADATA_FILE = ".transfer-meta.json";
const WINDOWS_RESERVED_NAME = /^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(\..*)?$/i;

export function safeName(name: string): string {
  let cleaned = name
    .replace(/[\\/:*?"<>|\0]/g, "_")
    .trim()
    .replace(/[. ]+$/g, "");
  if (WINDOWS_RESERVED_NAME.test(cleaned)) cleaned = `_${cleaned}`;
  return cleaned || "received-file";
}

/**
 * Incoming bytes are always staged in origin-private storage. A user-visible
 * destination file is created only after WebRTC has received every byte and
 * the caller has verified its SHA-256 digest.
 */
export class TransactionalSink implements ReceiveSink {
  private readonly streams = new Map<string, FileSystemWritableFileStream>();
  private readonly handles = new Map<string, FileSystemFileHandle>();
  private readonly stagingNames = new Map<string, string>();
  private readonly completedFiles = new Set<string>();
  private readonly reservedNames = new Set<string>();
  private root: FileSystemDirectoryHandle | undefined;
  private staging: FileSystemDirectoryHandle | undefined;
  private aborted = false;

  constructor(
    private readonly transferId: string,
    private readonly destination: FileSystemDirectoryHandle | undefined,
    private readonly getRoot: RootProvider = () =>
      navigator.storage.getDirectory(),
  ) {}

  async open(file: TransferFile, offset: number): Promise<void> {
    if (this.aborted) throw new Error("Transfer destination was cancelled");
    const staging = await this.stagingDirectory();
    const stagingName = `${file.id}-${safeName(file.name)}`;
    const handle = await staging.getFileHandle(stagingName, { create: true });
    const stream = await handle.createWritable({
      keepExistingData: offset > 0,
    });
    try {
      if (offset === 0) {
        // Reserve the complete staging file before the sender transmits data.
        // Browser quota estimates are advisory and can be reduced at any time;
        // preallocation turns a late, destructive quota failure into an
        // immediate and recoverable refusal.
        await stream.truncate(file.size);
        await stream.seek(0);
      } else {
        await stream.seek(offset);
      }
    } catch (error) {
      await stream.abort().catch(() => undefined);
      await staging.removeEntry(stagingName).catch(() => undefined);
      if (
        error instanceof DOMException &&
        error.name === "QuotaExceededError"
      ) {
        throw new Error(
          `The browser cannot reserve ${Math.ceil(file.size / (1024 * 1024))} MB of temporary storage for this file`,
          { cause: error },
        );
      }
      throw error;
    }
    this.handles.set(file.id, handle);
    this.stagingNames.set(file.id, stagingName);
    this.streams.set(file.id, stream);
  }

  async write(fileId: string, chunk: BufferSource): Promise<void> {
    if (this.aborted) throw new Error("Transfer destination was cancelled");
    const stream = this.streams.get(fileId);
    if (!stream) throw new Error("Temporary destination is not open");
    await stream.write(chunk);
  }

  async close(file: TransferFile): Promise<SavedFile> {
    if (this.aborted) throw new Error("Transfer destination was cancelled");
    const stream = this.streams.get(file.id);
    const handle = this.handles.get(file.id);
    if (!stream || !handle)
      throw new Error("Temporary destination is not open");
    await stream.close();
    this.streams.delete(file.id);

    const stagedFile = await handle.getFile();
    if (stagedFile.size !== file.size)
      throw new Error("Staged file size does not match the transfer manifest");

    if (!this.destination) {
      this.completedFiles.add(file.id);
      return {
        fileId: file.id,
        name: file.name,
        url: URL.createObjectURL(stagedFile),
      };
    }

    const chosenName = await this.availableName(safeName(file.name));
    let destinationStream: FileSystemWritableFileStream | undefined;
    try {
      const destinationHandle = await this.destination.getFileHandle(
        chosenName,
        { create: true },
      );
      destinationStream = await destinationHandle.createWritable();
      await destinationStream.write(stagedFile);
      await destinationStream.close();
    } catch (error) {
      await destinationStream?.abort().catch(() => undefined);
      await this.destination.removeEntry(chosenName).catch(() => undefined);
      throw error;
    }

    this.completedFiles.add(file.id);
    await this.removeStagingFile(file.id);
    return { fileId: file.id, name: chosenName };
  }

  async finish(): Promise<void> {
    if (this.destination) await this.removeStagingDirectory();
  }

  async abort(): Promise<void> {
    if (this.aborted) return;
    this.aborted = true;
    await Promise.allSettled(
      [...this.streams.values()].map((stream) => stream.abort()),
    );
    this.streams.clear();

    // Preserve only files that already completed and were exposed as browser
    // downloads. Every incomplete staging entry is removed.
    const incompleteIds = [...this.stagingNames.keys()].filter(
      (fileId) => !this.completedFiles.has(fileId),
    );
    await Promise.allSettled(
      incompleteIds.map((fileId) => this.removeStagingFile(fileId)),
    );
    if (this.destination || this.completedFiles.size === 0)
      await this.removeStagingDirectory();
  }

  private async stagingDirectory(): Promise<FileSystemDirectoryHandle> {
    if (this.staging) return this.staging;
    this.root = await this.getRoot();
    this.staging = await this.root.getDirectoryHandle(
      `${STAGING_PREFIX}${this.transferId}`,
      { create: true },
    );
    const metadata = await this.staging.getFileHandle(METADATA_FILE, {
      create: true,
    });
    const metadataStream = await metadata.createWritable();
    await metadataStream.write(JSON.stringify({ updatedAt: Date.now() }));
    await metadataStream.close();
    return this.staging;
  }

  private async removeStagingFile(fileId: string): Promise<void> {
    const stagingName = this.stagingNames.get(fileId);
    if (!stagingName || !this.staging) return;
    await this.staging.removeEntry(stagingName).catch((error: unknown) => {
      if (!(error instanceof DOMException && error.name === "NotFoundError"))
        throw error;
    });
    this.stagingNames.delete(fileId);
    this.handles.delete(fileId);
  }

  private async removeStagingDirectory(): Promise<void> {
    if (!this.root || !this.staging) return;
    await this.root
      .removeEntry(`${STAGING_PREFIX}${this.transferId}`, { recursive: true })
      .catch((error: unknown) => {
        if (!(error instanceof DOMException && error.name === "NotFoundError"))
          throw error;
      });
    this.staging = undefined;
  }

  private async availableName(requested: string): Promise<string> {
    if (!this.destination) return requested;
    const dot = requested.lastIndexOf(".");
    const stem = dot > 0 ? requested.slice(0, dot) : requested;
    const extension = dot > 0 ? requested.slice(dot) : "";
    for (let index = 1; index < 10_000; index += 1) {
      const candidate =
        index === 1 ? requested : `${stem} (${index})${extension}`;
      if (this.reservedNames.has(candidate)) continue;
      try {
        await this.destination.getFileHandle(candidate);
      } catch (error) {
        if (error instanceof DOMException && error.name === "NotFoundError") {
          this.reservedNames.add(candidate);
          return candidate;
        }
        throw error;
      }
    }
    throw new Error("Could not create a unique destination filename");
  }
}

type DownloadMessage = {
  type: "prepared" | "ready" | "ack" | "closed" | "aborted" | "cancelled";
  sequence?: number;
  reason?: string;
};

type StreamingFile = {
  file: TransferFile;
  port: MessagePort;
  sequence: number;
  prepared: Promise<void>;
  resolvePrepared: () => void;
  rejectPrepared: (reason: Error) => void;
  ready: Promise<void>;
  resolveReady: () => void;
  rejectReady: (reason: Error) => void;
  closed: Promise<void>;
  resolveClosed: () => void;
  rejectClosed: (reason: Error) => void;
  bufferedBytes: number;
  writes: Map<number, number>;
  drainWaiters: Set<{
    maximum: number;
    resolve: () => void;
    reject: (reason: Error) => void;
  }>;
};

/**
 * Streams verified WebRTC input into the browser download manager. This uses
 * the same disk path as a normal HTTP download and therefore does not consume
 * origin-private storage quota. The browser exposes the final download only
 * when the response stream closes after SHA-256 verification.
 */
export class StreamingDownloadSink implements ReceiveSink {
  private readonly files = new Map<string, StreamingFile>();
  private readonly completedFiles = new Set<string>();
  private readonly bufferHighWaterMark = downloadBufferLimit();
  private aborted = false;

  constructor(
    private readonly transferId: string,
    private readonly getWorker: WorkerProvider = activeDownloadWorker,
    private readonly startDownload: DownloadStarter = triggerBrowserDownload,
  ) {}

  async open(file: TransferFile, offset: number): Promise<void> {
    if (this.aborted) throw new Error("Transfer destination was cancelled");
    if (offset !== 0)
      throw new Error("A browser download cannot resume after a page reload");

    const worker = await this.getWorker();
    const channel = new MessageChannel();
    let resolveReady!: () => void;
    let rejectReady!: (reason: Error) => void;
    let resolvePrepared!: () => void;
    let rejectPrepared!: (reason: Error) => void;
    let resolveClosed!: () => void;
    let rejectClosed!: (reason: Error) => void;
    const state: StreamingFile = {
      file,
      port: channel.port1,
      sequence: 0,
      prepared: new Promise<void>((resolve, reject) => {
        resolvePrepared = resolve;
        rejectPrepared = reject;
      }),
      resolvePrepared: () => resolvePrepared(),
      rejectPrepared: (reason) => rejectPrepared(reason),
      ready: new Promise<void>((resolve, reject) => {
        resolveReady = resolve;
        rejectReady = reject;
      }),
      resolveReady: () => resolveReady(),
      rejectReady: (reason) => rejectReady(reason),
      closed: new Promise<void>((resolve, reject) => {
        resolveClosed = resolve;
        rejectClosed = reject;
      }),
      resolveClosed: () => resolveClosed(),
      rejectClosed: (reason) => rejectClosed(reason),
      bufferedBytes: 0,
      writes: new Map(),
      drainWaiters: new Set(),
    };
    channel.port1.onmessage = (event: MessageEvent<DownloadMessage>) =>
      this.handleMessage(state, event.data);
    channel.port1.start();
    this.files.set(file.id, state);

    const downloadId = `${this.transferId}-${file.id}-${crypto.randomUUID()}`;
    worker.postMessage(
      {
        type: "prepare-download",
        id: downloadId,
        name: safeName(file.name),
        size: file.size,
        mime: file.type,
      },
      [channel.port2],
    );

    await withTimeout(
      state.prepared,
      10_000,
      "Browser download could not be prepared",
    );
    this.startDownload(
      `/__transfer_download__/${encodeURIComponent(downloadId)}`,
      safeName(file.name),
    );
    await withTimeout(state.ready, 10_000, "Browser download did not start");
  }

  async write(fileId: string, chunk: BufferSource): Promise<void> {
    if (this.aborted) throw new Error("Transfer destination was cancelled");
    const state = this.files.get(fileId);
    if (!state) throw new Error("Browser download is not open");

    const view =
      chunk instanceof ArrayBuffer
        ? new Uint8Array(chunk)
        : new Uint8Array(chunk.buffer, chunk.byteOffset, chunk.byteLength);
    const transferable =
      view.buffer instanceof ArrayBuffer ? view.buffer : view.slice().buffer;
    const offset = transferable === view.buffer ? view.byteOffset : 0;
    const sequence = state.sequence;
    state.sequence += 1;
    state.bufferedBytes += view.byteLength;
    state.writes.set(sequence, view.byteLength);
    state.port.postMessage(
      {
        type: "chunk",
        sequence,
        buffer: transferable,
        offset,
        length: view.byteLength,
      },
      [transferable],
    );
    if (state.bufferedBytes >= this.bufferHighWaterMark) {
      await this.waitForBufferedBytes(
        state,
        this.bufferHighWaterMark / 2,
        30_000,
      );
    }
  }

  async close(file: TransferFile): Promise<SavedFile> {
    if (this.aborted) throw new Error("Transfer destination was cancelled");
    const state = this.files.get(file.id);
    if (!state) throw new Error("Browser download is not open");
    await this.waitForBufferedBytes(state, 0, 30_000);
    state.port.postMessage({ type: "end" });
    await withTimeout(state.closed, 30_000, "Browser download did not finish");
    this.completedFiles.add(file.id);
    this.files.delete(file.id);
    return { fileId: file.id, name: safeName(file.name) };
  }

  async finish(): Promise<void> {}

  async abort(): Promise<void> {
    if (this.aborted) return;
    this.aborted = true;
    for (const [fileId, state] of this.files) {
      if (!this.completedFiles.has(fileId)) {
        state.port.postMessage({ type: "abort", reason: "Transfer aborted" });
        const error = new Error("Transfer aborted");
        state.rejectPrepared(error);
        state.rejectReady(error);
        state.rejectClosed(error);
        for (const waiter of state.drainWaiters) waiter.reject(error);
        state.drainWaiters.clear();
      }
      state.port.close();
    }
    this.files.clear();
  }

  private handleMessage(state: StreamingFile, message: DownloadMessage): void {
    if (message.type === "prepared") {
      state.resolvePrepared();
      return;
    }
    if (message.type === "ready") {
      state.resolveReady();
      return;
    }
    if (message.type === "ack" && message.sequence !== undefined) {
      const bytes = state.writes.get(message.sequence);
      if (bytes === undefined) return;
      state.writes.delete(message.sequence);
      state.bufferedBytes = Math.max(0, state.bufferedBytes - bytes);
      for (const waiter of [...state.drainWaiters]) {
        if (state.bufferedBytes > waiter.maximum) continue;
        state.drainWaiters.delete(waiter);
        waiter.resolve();
      }
      return;
    }
    if (message.type === "closed") {
      state.resolveClosed();
      return;
    }
    if (message.type === "cancelled" || message.type === "aborted") {
      const error = new Error(
        message.reason || "Browser download was cancelled",
      );
      state.rejectPrepared(error);
      state.rejectReady(error);
      state.rejectClosed(error);
      for (const waiter of state.drainWaiters) waiter.reject(error);
      state.drainWaiters.clear();
      state.writes.clear();
    }
  }

  private async waitForBufferedBytes(
    state: StreamingFile,
    maximum: number,
    timeoutMs: number,
  ): Promise<void> {
    if (state.bufferedBytes <= maximum) return;
    let waiter!: {
      maximum: number;
      resolve: () => void;
      reject: (reason: Error) => void;
    };
    const drained = new Promise<void>((resolve, reject) => {
      waiter = { maximum, resolve, reject };
      state.drainWaiters.add(waiter);
    });
    try {
      await withTimeout(drained, timeoutMs, "Browser download stopped writing");
    } finally {
      state.drainWaiters.delete(waiter);
    }
  }
}

/** Starts a normal browser-managed download after a file is fully verified. */
export function startBrowserDownload(file: SavedFile): void {
  if (!file.url) return;
  const link = document.createElement("a");
  link.href = file.url;
  link.download = file.name;
  link.hidden = true;
  document.body.append(link);
  link.click();
  link.remove();
}

export async function createReceiveSink(
  transferId: string,
  destination: "folder" | "browser",
  requiredBytes: number,
): Promise<{ sink: ReceiveSink; directToFolder: boolean }> {
  let directory: FileSystemDirectoryHandle | undefined;
  if (destination === "folder") {
    if (!window.showDirectoryPicker)
      throw new Error("This browser cannot save directly to a chosen folder");
    directory = await window.showDirectoryPicker({ mode: "readwrite" });
  }
  if (destination === "browser" && supportsStreamingDownloads()) {
    try {
      await activeDownloadWorker();
      return {
        sink: new StreamingDownloadSink(transferId),
        directToFolder: false,
      };
    } catch {
      // Older/private browser modes fall back to transactional origin storage.
    }
  }
  if (!navigator.storage?.getDirectory)
    throw new Error("This browser cannot stream large files to storage");
  try {
    const estimate = await navigator.storage.estimate();
    const available =
      estimate.quota === undefined
        ? undefined
        : estimate.quota - (estimate.usage ?? 0);
    if (available !== undefined && available < requiredBytes) {
      throw new Error(
        `Not enough temporary browser storage is available (${Math.ceil(requiredBytes / (1024 * 1024))} MB required)`,
      );
    }
  } catch (error) {
    if (
      error instanceof Error &&
      error.message.startsWith("Not enough temporary browser storage")
    )
      throw error;
  }
  void navigator.storage.persist?.().catch(() => false);
  return {
    sink: new TransactionalSink(transferId, directory),
    directToFolder: Boolean(directory),
  };
}

function supportsStreamingDownloads(): boolean {
  return (
    "serviceWorker" in navigator &&
    typeof ReadableStream !== "undefined" &&
    typeof MessageChannel !== "undefined"
  );
}

function downloadBufferLimit(): number {
  if (typeof navigator === "undefined") return 8 * 1024 * 1024;
  const hints = navigator as Navigator & { deviceMemory?: number };
  if ((hints.deviceMemory ?? 4) <= 2 || hints.hardwareConcurrency <= 2)
    return 4 * 1024 * 1024;
  if ((hints.deviceMemory ?? 4) >= 8 && hints.hardwareConcurrency >= 8)
    return 16 * 1024 * 1024;
  return 8 * 1024 * 1024;
}

async function activeDownloadWorker(): Promise<ServiceWorker> {
  if (!("serviceWorker" in navigator))
    throw new Error("Streaming downloads are not supported");
  await navigator.serviceWorker.register("/download-sw.js", {
    scope: "/",
    updateViaCache: "none",
  });
  const registration = await navigator.serviceWorker.ready;
  if (navigator.serviceWorker.controller)
    return navigator.serviceWorker.controller;

  await withTimeout(
    new Promise<void>((resolve) =>
      navigator.serviceWorker.addEventListener(
        "controllerchange",
        () => resolve(),
        {
          once: true,
        },
      ),
    ),
    10_000,
    "Download service worker did not take control",
  );
  if (!navigator.serviceWorker.controller && !registration.active)
    throw new Error("Download service worker is not active");
  return navigator.serviceWorker.controller ?? registration.active!;
}

function triggerBrowserDownload(url: string): void {
  // Chromium intentionally bypasses service-worker fetch handlers for anchors
  // with the download attribute. A hidden navigation is intercepted normally;
  // Content-Disposition in the worker response turns it into a download.
  const frame = document.createElement("iframe");
  frame.src = url;
  frame.hidden = true;
  document.body.append(frame);
  setTimeout(() => frame.remove(), 60_000);
}

async function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  message: string,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(message)), timeoutMs);
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

type IterableDirectoryHandle = FileSystemDirectoryHandle & {
  entries(): AsyncIterableIterator<[string, FileSystemHandle]>;
};

/** Removes abandoned transfer staging while preserving recent or active work. */
export async function cleanupStaleTransfers(
  maxAgeMs = 24 * 60 * 60 * 1000,
  getRoot?: RootProvider,
): Promise<void> {
  if (!getRoot && !navigator.storage?.getDirectory) return;
  const root = await (getRoot ?? (() => navigator.storage.getDirectory()))();
  const entries = (root as IterableDirectoryHandle).entries?.();
  if (!entries) return;
  const cutoff = Date.now() - maxAgeMs;

  for await (const [name, handle] of entries) {
    if (!name.startsWith(STAGING_PREFIX) || handle.kind !== "directory")
      continue;
    const directory = handle as IterableDirectoryHandle;
    let lastUpdated = 0;
    try {
      const metadata = await directory.getFileHandle(METADATA_FILE);
      const parsed = JSON.parse(await (await metadata.getFile()).text()) as {
        updatedAt?: unknown;
      };
      if (typeof parsed.updatedAt === "number") lastUpdated = parsed.updatedAt;
    } catch {
      // Legacy staging directories did not contain metadata; inspect files below.
    }
    try {
      for await (const [childName, child] of directory.entries()) {
        if (childName === METADATA_FILE) continue;
        if (child.kind !== "file") continue;
        lastUpdated = Math.max(
          lastUpdated,
          (await (child as FileSystemFileHandle).getFile()).lastModified,
        );
      }
    } catch {
      continue;
    }
    if (lastUpdated > 0 && lastUpdated < cutoff) {
      await root.removeEntry(name, { recursive: true }).catch(() => undefined);
    }
  }
}
