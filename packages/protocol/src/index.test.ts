import { describe, expect, it } from "vitest";
import {
  parseClientMessage,
  parseServerMessage,
  parseSignalData,
  parseTransferControl,
} from "./index.js";

describe("client protocol", () => {
  const publicKey = "A".repeat(87);

  it("accepts a valid room join", () => {
    expect(
      parseClientMessage(
        JSON.stringify({
          type: "join-room",
          code: "123456",
          deviceName: "Pixel",
          publicKey,
        }),
      ),
    ).toEqual({
      type: "join-room",
      code: "123456",
      deviceName: "Pixel",
      publicKey,
    });
  });

  it("rejects malformed room codes", () => {
    expect(() =>
      parseClientMessage(
        JSON.stringify({
          type: "join-room",
          code: "123",
          deviceName: "Pixel",
          publicKey,
        }),
      ),
    ).toThrow();
  });

  it("accepts a generation-tagged reset offer for channel recovery", () => {
    expect(
      parseSignalData({
        kind: "description",
        generation: 3,
        reset: true,
        description: { type: "offer", sdp: "v=0" },
      }),
    ).toMatchObject({
      kind: "description",
      generation: 3,
      reset: true,
    });
  });

  it("accepts one bounded auxiliary SCTP lane", () => {
    expect(
      parseSignalData({
        kind: "description",
        generation: 3,
        lane: 1,
        description: { type: "offer", sdp: "v=0" },
      }),
    ).toMatchObject({ lane: 1 });
    expect(() =>
      parseSignalData({
        kind: "candidate",
        lane: 2,
        candidate: null,
      }),
    ).toThrow();
  });

  it("accepts only bounded encrypted urgent transfer controls", () => {
    const transferId = "1b908b12-5df0-48a5-a68e-1f97eb3ce483";
    expect(
      parseSignalData({
        kind: "transfer-control",
        transferId,
        control: {
          type: "pause-state",
          paused: true,
          reason: "user",
          revision: 4,
        },
      }),
    ).toEqual({
      kind: "transfer-control",
      transferId,
      control: {
        type: "pause-state",
        paused: true,
        reason: "user",
        revision: 4,
      },
    });
    expect(() =>
      parseSignalData({
        kind: "transfer-control",
        transferId: "not-a-transfer-id",
        control: { type: "cancel", reason: "stopped" },
      }),
    ).toThrow();
    expect(() =>
      parseSignalData({
        kind: "transfer-control",
        transferId,
        control: { type: "cancel", reason: "x".repeat(257) },
      }),
    ).toThrow();
  });

  it("accepts a receiver recovery request", () => {
    expect(parseClientMessage('{"type":"request-recovery"}')).toEqual({
      type: "request-recovery",
    });
  });

  it("accepts only explicit relay consent and readiness messages", () => {
    expect(
      parseClientMessage('{"type":"relay-choice","approved":true}'),
    ).toEqual({ type: "relay-choice", approved: true });
    expect(parseClientMessage('{"type":"relay-ready"}')).toEqual({
      type: "relay-ready",
    });
    expect(() =>
      parseClientMessage('{"type":"relay-choice","approved":"yes"}'),
    ).toThrow();
  });

  it("accepts monotonic pause revisions while remaining rolling-deploy compatible", () => {
    expect(
      parseTransferControl(
        '{"type":"pause-state","paused":true,"reason":"user","revision":3}',
      ),
    ).toEqual({
      type: "pause-state",
      paused: true,
      reason: "user",
      revision: 3,
    });
    expect(
      parseTransferControl('{"type":"pause-state","paused":false}'),
    ).toEqual({ type: "pause-state", paused: false });
  });

  it("accepts a bounded receiver processing window on ready messages", () => {
    expect(
      parseTransferControl(
        '{"type":"ready","transferId":"1b908b12-5df0-48a5-a68e-1f97eb3ce483","offsets":{},"receiveWindowBytes":524288}',
      ),
    ).toMatchObject({ receiveWindowBytes: 524288 });
    expect(() =>
      parseTransferControl(
        '{"type":"ready","transferId":"1b908b12-5df0-48a5-a68e-1f97eb3ce483","offsets":{},"receiveWindowBytes":1024}',
      ),
    ).toThrow();
  });

  it("rejects unvalidated server and transfer-control fields", () => {
    expect(() =>
      parseServerMessage(JSON.stringify({ type: "signal", payload: "short" })),
    ).toThrow();
    expect(() =>
      parseTransferControl(
        JSON.stringify({
          type: "progress-ack",
          fileId: "not-a-uuid",
          offset: -1,
        }),
      ),
    ).toThrow();
    expect(() =>
      parseTransferControl(
        JSON.stringify({ type: "cancel", reason: "x", unexpected: true }),
      ),
    ).toThrow();
  });

  it("accepts safe folder paths and rejects traversal paths", () => {
    const valid = {
      type: "manifest",
      manifest: {
        transferId: "1b908b12-5df0-48a5-a68e-1f97eb3ce483",
        files: [
          {
            id: "fa457954-dd03-4a40-8762-d20a643f1403",
            name: "report.pdf",
            relativePath: "project/docs/report.pdf",
            size: 4,
            type: "application/pdf",
            lastModified: 0,
          },
        ],
        totalBytes: 4,
      },
    };
    expect(parseTransferControl(JSON.stringify(valid))).toMatchObject(valid);
    valid.manifest.files[0]!.relativePath = "../report.pdf";
    expect(() => parseTransferControl(JSON.stringify(valid))).toThrow();
  });

  it("rejects duplicate file identifiers and incorrect manifest totals", () => {
    const file = {
      id: "fa457954-dd03-4a40-8762-d20a643f1403",
      name: "report.pdf",
      size: 4,
      type: "application/pdf",
      lastModified: 0,
    };
    const manifest = {
      type: "manifest",
      manifest: {
        transferId: "1b908b12-5df0-48a5-a68e-1f97eb3ce483",
        files: [file, file],
        totalBytes: 8,
      },
    };
    expect(() => parseTransferControl(JSON.stringify(manifest))).toThrow();

    manifest.manifest.files = [file];
    expect(() => parseTransferControl(JSON.stringify(manifest))).toThrow();
  });

  it("accepts the 100-file boundary and rejects the 101st file", () => {
    const files = Array.from({ length: 101 }, (_, index) => ({
      id: `00000000-0000-4000-8000-${index.toString().padStart(12, "0")}`,
      name: `file-${index}.bin`,
      relativePath: `folder-${index % 10}/file-${index}.bin`,
      size: index,
      type: "application/octet-stream",
      lastModified: 0,
    }));
    const control = (selected: typeof files) =>
      JSON.stringify({
        type: "manifest",
        manifest: {
          transferId: "1b908b12-5df0-48a5-a68e-1f97eb3ce483",
          files: selected,
          totalBytes: selected.reduce((total, file) => total + file.size, 0),
        },
      });

    expect(parseTransferControl(control(files.slice(0, 100)))).toBeDefined();
    expect(() => parseTransferControl(control(files))).toThrow();
  });

  it.each([
    "project//report.pdf",
    "project/./report.pdf",
    "project/../report.pdf",
    "/project/report.pdf",
    "project/report.pdf/",
    "project\\report.pdf",
  ])("rejects unsafe or ambiguous folder path %s", (relativePath) => {
    expect(() =>
      parseTransferControl(
        JSON.stringify({
          type: "manifest",
          manifest: {
            transferId: "1b908b12-5df0-48a5-a68e-1f97eb3ce483",
            files: [
              {
                id: "fa457954-dd03-4a40-8762-d20a643f1403",
                name: "report.pdf",
                relativePath,
                size: 1,
                type: "application/pdf",
                lastModified: 0,
              },
            ],
            totalBytes: 1,
          },
        }),
      ),
    ).toThrow();
  });

  it("rejects unsafe integer overflow in manifest totals and offsets", () => {
    const unsafe = Number.MAX_SAFE_INTEGER + 1;
    expect(() =>
      parseTransferControl(
        JSON.stringify({
          type: "ready",
          transferId: "1b908b12-5df0-48a5-a68e-1f97eb3ce483",
          offsets: { "fa457954-dd03-4a40-8762-d20a643f1403": unsafe },
        }),
      ),
    ).toThrow();
  });
});
