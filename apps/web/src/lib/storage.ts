import type { TransferFile, TransferManifest } from "@transfer/protocol";

export type SavedFile = { fileId: string; name: string; url?: string };

export interface ReceiveSink {
  open(file: TransferFile, offset: number): Promise<void>;
  write(fileId: string, chunk: BufferSource): Promise<void>;
  close(file: TransferFile): Promise<SavedFile>;
  finish(): Promise<void>;
  abort(): Promise<void>;
}

type RootProvider = () => Promise<FileSystemDirectoryHandle>;

const STAGING_PREFIX = "transfer-";
const METADATA_FILE = ".transfer-meta.json";
const WINDOWS_RESERVED_NAME = /^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(\..*)?$/i;

export function safeName(name: string): string {
  let cleaned = name
    // File names are untrusted peer metadata; strip embedded header/control bytes.
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f\\/:*?"<>|]/gu, "_")
    .replace(/[\u202a-\u202e\u2066-\u2069]/gu, "_")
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
  private readonly reservedNames = new Map<string, Set<string>>();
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

    const target = await this.destinationTarget(file);
    const chosenName = await this.availableName(
      target.directory,
      target.key,
      safeName(file.name),
    );
    let destinationStream: FileSystemWritableFileStream | undefined;
    try {
      const destinationHandle = await target.directory.getFileHandle(
        chosenName,
        { create: true },
      );
      destinationStream = await destinationHandle.createWritable();
      await destinationStream.write(stagedFile);
      await destinationStream.close();
    } catch (error) {
      await destinationStream?.abort().catch(() => undefined);
      await target.directory.removeEntry(chosenName).catch(() => undefined);
      throw error;
    }

    this.completedFiles.add(file.id);
    await this.removeStagingFile(file.id);
    return {
      fileId: file.id,
      name: target.key ? `${target.key}/${chosenName}` : chosenName,
    };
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

  private async destinationTarget(file: TransferFile): Promise<{
    directory: FileSystemDirectoryHandle;
    key: string;
  }> {
    if (!this.destination) throw new Error("No destination folder is open");
    const directories = file.relativePath?.split("/").slice(0, -1) ?? [];
    let directory = this.destination;
    const safeDirectories: string[] = [];
    for (const rawName of directories) {
      const name = safeName(rawName);
      directory = await directory.getDirectoryHandle(name, { create: true });
      safeDirectories.push(name);
    }
    return { directory, key: safeDirectories.join("/") };
  }

  private async availableName(
    directory: FileSystemDirectoryHandle,
    directoryKey: string,
    requested: string,
  ): Promise<string> {
    let reserved = this.reservedNames.get(directoryKey);
    if (!reserved) {
      reserved = new Set<string>();
      this.reservedNames.set(directoryKey, reserved);
    }
    const dot = requested.lastIndexOf(".");
    const stem = dot > 0 ? requested.slice(0, dot) : requested;
    const extension = dot > 0 ? requested.slice(dot) : "";
    for (let index = 1; index < 10_000; index += 1) {
      const candidate =
        index === 1 ? requested : `${stem} (${index})${extension}`;
      if (reserved.has(candidate)) continue;
      try {
        await directory.getFileHandle(candidate);
      } catch (error) {
        if (error instanceof DOMException && error.name === "NotFoundError") {
          reserved.add(candidate);
          return candidate;
        }
        throw error;
      }
    }
    throw new Error("Could not create a unique destination filename");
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
  manifest: TransferManifest,
  destination: "folder" | "browser",
): Promise<{ sink: ReceiveSink; directToFolder: boolean }> {
  const containsFolders = manifest.files.some((file) => file.relativePath);
  if (containsFolders && destination !== "folder") {
    throw new Error(
      "Choose a destination folder so the received folder structure can be preserved",
    );
  }
  let directory: FileSystemDirectoryHandle | undefined;
  if (destination === "folder") {
    if (!window.showDirectoryPicker)
      throw new Error("This browser cannot save directly to a chosen folder");
    directory = await window.showDirectoryPicker({ mode: "readwrite" });
  }
  if (!navigator.storage?.getDirectory)
    throw new Error(
      "This browser cannot safely stage files before downloading them",
    );
  await navigator.storage.persist?.().catch(() => false);
  try {
    const estimate = await navigator.storage.estimate();
    const available =
      estimate.quota === undefined
        ? undefined
        : estimate.quota - (estimate.usage ?? 0);
    if (available !== undefined && available < manifest.totalBytes) {
      throw new Error(
        `Not enough temporary browser storage is available (${Math.ceil(manifest.totalBytes / (1024 * 1024))} MB required)`,
      );
    }
  } catch (error) {
    if (
      error instanceof Error &&
      error.message.startsWith("Not enough temporary browser storage")
    )
      throw error;
  }
  return {
    sink: new TransactionalSink(manifest.transferId, directory),
    directToFolder: Boolean(directory),
  };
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
