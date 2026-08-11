export const MAX_TRANSFER_FILES = 100;

type LegacyFileEntry = {
  isFile: true;
  isDirectory: false;
  name: string;
  file(
    resolve: (file: File) => void,
    reject: (reason: DOMException) => void,
  ): void;
};

type LegacyDirectoryEntry = {
  isFile: false;
  isDirectory: true;
  name: string;
  createReader(): {
    readEntries(
      resolve: (entries: LegacyEntry[]) => void,
      reject: (reason: DOMException) => void,
    ): void;
  };
};

type LegacyEntry = LegacyFileEntry | LegacyDirectoryEntry;
type IterableDirectoryHandle = FileSystemDirectoryHandle & {
  values(): AsyncIterableIterator<FileSystemHandle>;
};
type DroppedItem = DataTransferItem & {
  webkitGetAsEntry?: () => LegacyEntry | null;
  getAsFileSystemHandle?: () => Promise<FileSystemHandle | null>;
};

const relativePaths = new WeakMap<File, string>();

export class FileSelectionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FileSelectionError";
  }
}

function normalizeRelativePath(path: string, fileName: string): string {
  const normalized = path.replaceAll("\\", "/").replace(/^\/+|\/+$/gu, "");
  const segments = normalized.split("/");
  if (
    !normalized ||
    segments.some(
      (segment) =>
        !segment || segment === "." || segment === ".." || segment.length > 255,
    ) ||
    segments.at(-1) !== fileName ||
    normalized.length > 1024
  ) {
    throw new FileSelectionError(`The path for ${fileName} is not supported`);
  }
  return normalized;
}

function rememberRelativePath(file: File, path: string): File {
  const normalized = normalizeRelativePath(path, file.name);
  if (normalized !== file.name) relativePaths.set(file, normalized);
  return file;
}

export function transferRelativePath(file: File): string | undefined {
  const path = relativePaths.get(file) || file.webkitRelativePath;
  if (!path) return undefined;
  const normalized = normalizeRelativePath(path, file.name);
  return normalized === file.name ? undefined : normalized;
}

/** Returns the top-level folders represented by relative manifest paths. */
export function transferFolderNames(
  files: readonly { relativePath?: string | undefined }[],
): string[] {
  const names = new Set<string>();
  for (const file of files) {
    const name = file.relativePath?.split("/", 1)[0];
    if (name) names.add(name);
  }
  return [...names];
}

class SelectionCollector {
  readonly files: File[] = [];

  add(file: File, path: string): void {
    if (this.files.length >= MAX_TRANSFER_FILES) {
      throw new FileSelectionError(
        `Choose a folder containing ${MAX_TRANSFER_FILES} files or fewer`,
      );
    }
    this.files.push(rememberRelativePath(file, path));
  }
}

function legacyFile(entry: LegacyFileEntry): Promise<File> {
  return new Promise((resolve, reject) => entry.file(resolve, reject));
}

function legacyEntries(entry: LegacyDirectoryEntry): Promise<LegacyEntry[]> {
  const reader = entry.createReader();
  return new Promise((resolve, reject) => {
    const all: LegacyEntry[] = [];
    const readBatch = () => {
      reader.readEntries((batch) => {
        if (batch.length === 0) return resolve(all);
        all.push(...batch);
        readBatch();
      }, reject);
    };
    readBatch();
  });
}

async function walkLegacy(
  entry: LegacyEntry,
  parent: string,
  collector: SelectionCollector,
): Promise<void> {
  const path = parent ? `${parent}/${entry.name}` : entry.name;
  if (entry.isFile) {
    collector.add(await legacyFile(entry), path);
    return;
  }
  for (const child of await legacyEntries(entry)) {
    await walkLegacy(child, path, collector);
  }
}

async function walkHandle(
  handle: FileSystemHandle,
  parent: string,
  collector: SelectionCollector,
): Promise<void> {
  const path = parent ? `${parent}/${handle.name}` : handle.name;
  if (handle.kind === "file") {
    collector.add(await (handle as FileSystemFileHandle).getFile(), path);
    return;
  }
  for await (const child of (handle as IterableDirectoryHandle).values()) {
    await walkHandle(child, path, collector);
  }
}

/** Recursively resolves dropped folders without treating them as zero-byte files. */
export async function filesFromDrop(
  dataTransfer: DataTransfer,
): Promise<File[]> {
  const collector = new SelectionCollector();
  const items = Array.from(dataTransfer.items).filter(
    (item) => item.kind === "file",
  ) as DroppedItem[];

  // Capture handles synchronously while the drop event's protected data store
  // is still available. The legacy API remains the broad compatibility path.
  const roots = items.map((item) => {
    const legacy = item.webkitGetAsEntry?.() as LegacyEntry | null | undefined;
    if (legacy) return { legacy };
    const modern = item.getAsFileSystemHandle?.();
    if (modern) return { modern, file: item.getAsFile() };
    return { file: item.getAsFile() };
  });

  for (const root of roots) {
    if ("legacy" in root) await walkLegacy(root.legacy, "", collector);
    else if ("modern" in root) {
      const handle = await root.modern;
      if (handle) await walkHandle(handle, "", collector);
      else if (root.file) collector.add(root.file, root.file.name);
    } else if (root.file) collector.add(root.file, root.file.name);
  }

  // Some browsers expose only DataTransfer.files for external drags.
  if (collector.files.length === 0 && items.length === 0) {
    for (const file of Array.from(dataTransfer.files)) {
      collector.add(file, file.webkitRelativePath || file.name);
    }
  }
  if (collector.files.length === 0) {
    throw new FileSelectionError("The selected folder contains no files");
  }
  return collector.files;
}
