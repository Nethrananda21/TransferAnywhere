import { describe, expect, it } from "vitest";
import {
  filesFromDrop,
  MAX_TRANSFER_FILES,
  transferFolderNames,
  transferRelativePath,
} from "./file-selection.js";

type Entry = {
  isFile: boolean;
  isDirectory: boolean;
  name: string;
  file?: (resolve: (file: File) => void) => void;
  createReader?: () => {
    readEntries(resolve: (entries: Entry[]) => void): void;
  };
};

function fileEntry(name: string, contents: string): Entry {
  return {
    isFile: true,
    isDirectory: false,
    name,
    file: (resolve) => resolve(new File([contents], name)),
  };
}

function directoryEntry(name: string, batches: Entry[][]): Entry {
  return {
    isFile: false,
    isDirectory: true,
    name,
    createReader: () => ({
      readEntries(resolve) {
        resolve(batches.shift() ?? []);
      },
    }),
  };
}

function transferWith(entry: Entry): DataTransfer {
  return {
    items: [
      {
        kind: "file",
        webkitGetAsEntry: () => entry,
        getAsFile: () => new File([], entry.name),
      },
    ],
    files: [],
  } as unknown as DataTransfer;
}

describe("filesFromDrop", () => {
  it("recursively expands folders instead of returning a zero-byte placeholder", async () => {
    const nested = directoryEntry("photos", [
      [
        fileEntry("cover.jpg", "cover"),
        directoryEntry("raw", [[fileEntry("image.raw", "pixels")], []]),
      ],
      [],
    ]);

    const files = await filesFromDrop(transferWith(nested));

    expect(
      files.map((file) => [transferRelativePath(file), file.size]),
    ).toEqual([
      ["photos/cover.jpg", 5],
      ["photos/raw/image.raw", 6],
    ]);
  });

  it("reads every directory batch", async () => {
    const folder = directoryEntry("batch", [
      [fileEntry("one.txt", "1")],
      [fileEntry("two.txt", "22")],
      [],
    ]);
    const files = await filesFromDrop(transferWith(folder));
    expect(files.map((file) => file.name)).toEqual(["one.txt", "two.txt"]);
  });

  it("bounds folder enumeration to the protocol file limit", async () => {
    const entries = Array.from({ length: MAX_TRANSFER_FILES + 1 }, (_, index) =>
      fileEntry(`${index}.txt`, "x"),
    );
    await expect(
      filesFromDrop(transferWith(directoryEntry("too-many", [entries, []]))),
    ).rejects.toThrow(`${MAX_TRANSFER_FILES} files or fewer`);
  });

  it("falls back to the plain file when a modern handle is unavailable", async () => {
    const file = new File(["fallback"], "fallback.txt");
    const transfer = {
      items: [
        {
          kind: "file",
          getAsFileSystemHandle: async () => null,
          getAsFile: () => file,
        },
      ],
      files: [file],
    } as unknown as DataTransfer;

    await expect(filesFromDrop(transfer)).resolves.toEqual([file]);
  });
});

describe("transferFolderNames", () => {
  it("detects each selected root folder without confusing ordinary files", () => {
    expect(
      transferFolderNames([
        { relativePath: "Django/manage.py" },
        { relativePath: "Django/app/settings.py" },
        { relativePath: "Photos/cover.jpg" },
        {},
      ]),
    ).toEqual(["Django", "Photos"]);
  });
});
