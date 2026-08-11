import { afterEach, describe, expect, it, vi } from "vitest";
import { SignalingClient } from "./signaling.js";

type SocketEvent = "open" | "message" | "close" | "error";

class FakeWebSocket {
  static readonly OPEN = 1;
  static readonly instances: FakeWebSocket[] = [];

  readonly listeners = new Map<SocketEvent, Array<(event: Event) => void>>();
  readonly sent: string[] = [];
  readyState = 0;

  constructor(readonly url: string) {
    FakeWebSocket.instances.push(this);
  }

  addEventListener(type: SocketEvent, listener: EventListener): void {
    const listeners = this.listeners.get(type) ?? [];
    listeners.push(listener);
    this.listeners.set(type, listeners);
  }

  send(payload: string): void {
    this.sent.push(payload);
  }

  close(): void {
    if (this.readyState === 3) return;
    this.readyState = 3;
    this.emit("close");
  }

  open(): void {
    this.readyState = FakeWebSocket.OPEN;
    this.emit("open");
  }

  disconnect(): void {
    this.close();
  }

  fail(): void {
    this.emit("error");
  }

  deliver(message: unknown): void {
    this.emit(
      "message",
      new MessageEvent("message", { data: JSON.stringify(message) }),
    );
  }

  private emit(type: SocketEvent, event: Event = new Event(type)): void {
    for (const listener of this.listeners.get(type) ?? []) listener(event);
  }
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  FakeWebSocket.instances.length = 0;
});

describe("SignalingClient reconnect lifecycle", () => {
  it("falls back to same-origin HTTPS when WebSocket upgrade fails", async () => {
    vi.stubGlobal("window", globalThis);
    vi.stubGlobal("location", {
      protocol: "https:",
      host: "transfer.example",
    });
    vi.stubGlobal("WebSocket", FakeWebSocket);
    const requests: Array<{ url: string; init?: RequestInit }> = [];
    vi.stubGlobal(
      "fetch",
      async (input: string | URL | Request, init?: RequestInit) => {
        const url = String(input);
        requests.push(init ? { url, init } : { url });
        if (url.endsWith("/poll"))
          return new Promise<Response>(() => undefined);
        return { ok: true } as Response;
      },
    );

    const statuses: boolean[] = [];
    const client = new SignalingClient(
      () => undefined,
      (connected) => statuses.push(connected),
    );
    const connected = client.connect();
    FakeWebSocket.instances[0]!.fail();
    await connected;
    await client.send({ type: "ping", at: 1 });

    expect(statuses).toEqual([true]);
    expect(
      requests.some(({ url }) => url.endsWith("/api/signaling/open")),
    ).toBe(true);
    const sent = requests.find(({ url }) => url.endsWith("/messages"));
    expect(JSON.parse(String(sent?.init?.body))).toEqual({
      message: JSON.stringify({ type: "ping", at: 1 }),
    });
    expect(sent?.init?.headers).toMatchObject({
      "X-Signal-Session": expect.stringMatching(/^[A-Za-z0-9_-]{43}$/u),
    });
    client.close();
  });

  it("does not leave ICE startup waiting on a blocked WebSocket upgrade", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("window", globalThis);
    vi.stubGlobal("location", {
      protocol: "https:",
      host: "transfer.example",
    });
    vi.stubGlobal("WebSocket", FakeWebSocket);
    const requests: string[] = [];
    vi.stubGlobal("fetch", async (input: string | URL | Request) => {
      const url = String(input);
      requests.push(url);
      if (url.endsWith("/poll")) return new Promise<Response>(() => undefined);
      return { ok: true } as Response;
    });

    const client = new SignalingClient(
      () => undefined,
      () => undefined,
    );
    const connected = client.connect();
    await vi.advanceTimersByTimeAsync(1_999);
    expect(requests).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    await connected;

    expect(requests.some((url) => url.endsWith("/api/signaling/open"))).toBe(
      true,
    );
    client.close();
  });

  it("cancels an old reconnect when the session is intentionally closed", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("window", globalThis);
    vi.stubGlobal("location", {
      protocol: "https:",
      host: "transfer.example",
    });
    vi.stubGlobal("WebSocket", FakeWebSocket);

    const client = new SignalingClient(
      () => undefined,
      () => undefined,
    );
    const connected = client.connect();
    const socket = FakeWebSocket.instances[0]!;
    socket.open();
    await connected;

    socket.disconnect();
    client.close();
    await vi.advanceTimersByTimeAsync(20_000);

    expect(FakeWebSocket.instances).toHaveLength(1);
  });

  it("resumes with the latest rotated token across repeated outages", async () => {
    vi.useFakeTimers();
    vi.spyOn(Math, "random").mockReturnValue(0);
    vi.stubGlobal("window", globalThis);
    vi.stubGlobal("location", {
      protocol: "https:",
      host: "transfer.example",
    });
    vi.stubGlobal("WebSocket", FakeWebSocket);

    const client = new SignalingClient(
      () => undefined,
      () => undefined,
    );
    const connected = client.connect();
    const first = FakeWebSocket.instances[0]!;
    first.open();
    await connected;
    first.deliver({
      type: "room-created",
      code: "123456",
      sessionToken: "A".repeat(32),
      expiresAt: Date.now() + 60_000,
    });

    first.disconnect();
    await vi.advanceTimersByTimeAsync(1_000);
    const second = FakeWebSocket.instances[1]!;
    second.open();
    await Promise.resolve();
    expect(second.sent.map((payload) => JSON.parse(payload))).toContainEqual({
      type: "resume",
      sessionToken: "A".repeat(32),
    });
    second.deliver({
      type: "resumed",
      role: "sender",
      sessionToken: "B".repeat(32),
      peerConnected: false,
    });

    second.disconnect();
    await vi.advanceTimersByTimeAsync(1_000);
    const third = FakeWebSocket.instances[2]!;
    third.open();
    await Promise.resolve();
    expect(third.sent.map((payload) => JSON.parse(payload))).toContainEqual({
      type: "resume",
      sessionToken: "B".repeat(32),
    });
    client.close();
  });
});
