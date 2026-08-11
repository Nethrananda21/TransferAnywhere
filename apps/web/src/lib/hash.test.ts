import { describe, expect, it, vi } from "vitest";
import { HashBatcher, HashClient } from "./hash.js";

type WorkerRequest = {
  id: number;
  action: string;
  fileId: string;
  chunk?: ArrayBuffer;
  saveState?: boolean;
};

class FakeWorker {
  readonly requests: WorkerRequest[] = [];
  private listener?: (event: MessageEvent) => void;
  private errorListener?: (event: ErrorEvent) => void;

  addEventListener(
    type: string,
    listener: EventListenerOrEventListenerObject,
  ): void {
    if (typeof listener !== "function") return;
    if (type === "message")
      this.listener = listener as (event: MessageEvent) => void;
    if (type === "error")
      this.errorListener = listener as (event: ErrorEvent) => void;
  }

  postMessage(request: WorkerRequest): void {
    this.requests.push(request);
  }

  terminate(): void {}

  reply(id: number, digest?: string, state?: ArrayBuffer): void {
    this.listener?.(
      new MessageEvent("message", {
        data: { id, ok: true, digest, state },
      }),
    );
  }

  fail(message: string): void {
    this.errorListener?.({ message } as ErrorEvent);
  }
}

describe("HashClient update pipeline", () => {
  it("bounds queued work and waits for every update before digesting", async () => {
    const worker = new FakeWorker();
    const hash = new HashClient(worker as unknown as Worker);
    const first = await hash.enqueueUpdate("file", new ArrayBuffer(4), 0, 4, 2);
    expect(first).toBeUndefined();

    let secondSettled = false;
    const second = hash
      .enqueueUpdate("file", new ArrayBuffer(4), 0, 4, 2)
      .then(() => {
        secondSettled = true;
      });
    await Promise.resolve();
    expect(secondSettled).toBe(false);
    expect(worker.requests.map((request) => request.action)).toEqual([
      "update",
      "update",
    ]);

    worker.reply(worker.requests[0]!.id);
    await second;
    const digest = hash.digest("file");
    await Promise.resolve();
    expect(worker.requests).toHaveLength(2);

    worker.reply(worker.requests[1]!.id);
    await vi.waitFor(() => expect(worker.requests).toHaveLength(3));
    const digestRequest = worker.requests.at(-1)!;
    expect(digestRequest.action).toBe("digest");
    worker.reply(digestRequest.id, "verified");
    await expect(digest).resolves.toBe("verified");
  });

  it("captures and restores a compact hashing checkpoint", async () => {
    const worker = new FakeWorker();
    const hash = new HashClient(worker as unknown as Worker);
    let checkpoint: Uint8Array | undefined;

    await hash.enqueueUpdate("file", new ArrayBuffer(4), 0, 4, 8, (state) => {
      checkpoint = state;
    });
    const update = worker.requests[0]!;
    expect(update.saveState).toBe(true);
    worker.reply(update.id, undefined, new Uint8Array([4, 5, 6]).buffer);
    await vi.waitFor(() =>
      expect(checkpoint).toEqual(new Uint8Array([4, 5, 6])),
    );

    const restore = hash.restore("file", checkpoint!);
    await vi.waitFor(() => expect(worker.requests).toHaveLength(2));
    const restoreRequest = worker.requests[1]!;
    expect(restoreRequest.action).toBe("restore");
    expect(new Uint8Array(restoreRequest.chunk!)).toEqual(
      new Uint8Array([4, 5, 6]),
    );
    worker.reply(restoreRequest.id);
    await restore;
  });

  it("rejects pending work instead of hanging when the worker crashes", async () => {
    const worker = new FakeWorker();
    const hash = new HashClient(worker as unknown as Worker);
    const pending = hash.init("file");

    await vi.waitFor(() => expect(worker.requests).toHaveLength(1));
    worker.fail("worker crashed");

    await expect(pending).rejects.toThrow("worker crashed");
  });
});

describe("HashBatcher", () => {
  it("coalesces contiguous frames into bounded worker updates", async () => {
    const worker = new FakeWorker();
    const hash = new HashClient(worker as unknown as Worker);
    const batches = new HashBatcher(hash, 8, 8);

    await batches.append("file", new Uint8Array([1, 2, 3]));
    expect(worker.requests).toHaveLength(0);

    await batches.append("file", new Uint8Array([4, 5, 6, 7, 8]));
    expect(worker.requests).toHaveLength(1);
    expect(new Uint8Array(worker.requests[0]!.chunk!)).toEqual(
      new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]),
    );

    await batches.append("file", new Uint8Array([9, 10, 11]));
    await batches.flush("file");
    expect(worker.requests).toHaveLength(2);
    expect(new Uint8Array(worker.requests[1]!.chunk!)).toEqual(
      new Uint8Array([9, 10, 11]),
    );
  });

  it("discards an incomplete batch when a file is reset", async () => {
    const worker = new FakeWorker();
    const hash = new HashClient(worker as unknown as Worker);
    const batches = new HashBatcher(hash, 8, 8);

    await batches.append("file", new Uint8Array([1, 2, 3]));
    batches.reset("file");
    await batches.flush("file");

    expect(worker.requests).toHaveLength(0);
  });
});
