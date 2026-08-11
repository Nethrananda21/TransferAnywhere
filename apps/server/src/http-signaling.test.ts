import { describe, expect, it, vi } from "vitest";
import {
  ConcurrentPollError,
  HttpSignalingConnection,
  SignalingBacklogError,
} from "./http-signaling.js";

describe("HTTPS signaling connection", () => {
  it("delivers queued messages through a waiting poll", async () => {
    const connection = new HttpSignalingConnection(
      "session",
      "192.0.2.1",
      () => undefined,
    );
    const pending = connection.poll(1_000);
    connection.send('{"type":"pong","at":1}');
    await expect(pending).resolves.toEqual({
      messages: ['{"type":"pong","at":1}'],
    });
  });

  it("allows only one outstanding poll per session", async () => {
    vi.useFakeTimers();
    const connection = new HttpSignalingConnection(
      "session",
      "192.0.2.1",
      () => undefined,
    );
    const first = connection.poll(1_000);
    await expect(connection.poll(1_000)).rejects.toBeInstanceOf(
      ConcurrentPollError,
    );
    await vi.advanceTimersByTimeAsync(1_000);
    await first;
    vi.useRealTimers();
  });

  it("serializes signaling work and bounds its backlog", async () => {
    const connection = new HttpSignalingConnection(
      "session",
      "192.0.2.1",
      () => undefined,
    );
    let release: (() => void) | undefined;
    const blocker = new Promise<void>((resolve) => {
      release = resolve;
    });
    const tasks = Array.from({ length: 8 }, () =>
      connection.run(() => blocker),
    );
    await expect(connection.run(async () => undefined)).rejects.toBeInstanceOf(
      SignalingBacklogError,
    );
    release!();
    await Promise.all(tasks);
  });

  it("reports closure to the current poll", async () => {
    const onClosed = vi.fn();
    const connection = new HttpSignalingConnection(
      "session",
      "192.0.2.1",
      onClosed,
    );
    const pending = connection.poll(1_000);
    connection.close(1013, "At capacity");
    await expect(pending).resolves.toEqual({
      messages: [],
      closed: { code: 1013, reason: "At capacity" },
    });
    await Promise.resolve();
    expect(onClosed).toHaveBeenCalledOnce();
  });
});
