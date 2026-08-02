import { describe, expect, it, vi } from "vitest";
import { HashClient } from "./hash.js";

type WorkerRequest = {
  id: number;
  action: string;
  fileId: string;
};

class FakeWorker {
  readonly requests: WorkerRequest[] = [];
  private listener?: (event: MessageEvent) => void;

  addEventListener(
    type: string,
    listener: EventListenerOrEventListenerObject,
  ): void {
    if (type !== "message" || typeof listener !== "function") return;
    this.listener = listener as (event: MessageEvent) => void;
  }

  postMessage(request: WorkerRequest): void {
    this.requests.push(request);
  }

  terminate(): void {}

  reply(id: number, digest?: string): void {
    this.listener?.(
      new MessageEvent("message", { data: { id, ok: true, digest } }),
    );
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
});
