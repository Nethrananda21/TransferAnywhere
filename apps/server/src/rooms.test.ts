import type { ClientMessage, ServerMessage } from "@transfer/protocol";
import { describe, expect, it } from "vitest";
import type { WebSocket } from "ws";
import { RoomRegistry } from "./rooms.js";
import type { RoomStore } from "./store.js";

class TestStore implements RoomStore {
  readonly codes = new Set<string>();
  readonly attempts = new Map<string, number>();
  extensions = 0;

  async claimCode(code: string): Promise<boolean> {
    if (this.codes.has(code)) return false;
    this.codes.add(code);
    return true;
  }

  async extendCode(code: string): Promise<boolean> {
    if (!this.codes.has(code)) return false;
    this.extensions += 1;
    return true;
  }

  async deleteCode(code: string): Promise<void> {
    this.codes.delete(code);
  }

  async allowAttempt(key: string, limit: number): Promise<boolean> {
    const count = (this.attempts.get(key) ?? 0) + 1;
    this.attempts.set(key, count);
    return count <= limit;
  }

  async ping(): Promise<void> {}
  async close(): Promise<void> {}
}

class TestSocket {
  readonly readyState = 1;
  readonly messages: ServerMessage[] = [];

  send(payload: string): void {
    this.messages.push(JSON.parse(payload) as ServerMessage);
  }
}

const asSocket = (socket: TestSocket) => socket as unknown as WebSocket;

function lastMessage<T extends ServerMessage["type"]>(
  socket: TestSocket,
  type: T,
) {
  return [...socket.messages]
    .reverse()
    .find((message) => message.type === type) as
    Extract<ServerMessage, { type: T }> | undefined;
}

async function send(
  registry: RoomRegistry,
  socket: TestSocket,
  message: ClientMessage,
): Promise<void> {
  await registry.handle(asSocket(socket), message);
}

describe("RoomRegistry recovery and abuse controls", () => {
  it("forwards receiver recovery requests and refreshes an approved room", async () => {
    const store = new TestStore();
    const registry = new RoomRegistry(store);
    const sender = new TestSocket();
    const receiver = new TestSocket();
    registry.register(asSocket(sender), "192.0.2.1");
    registry.register(asSocket(receiver), "192.0.2.2");

    await send(registry, sender, { type: "create-room", deviceName: "Sender" });
    const code = lastMessage(sender, "room-created")!.code;
    await send(registry, receiver, {
      type: "join-room",
      code,
      deviceName: "Receiver",
    });
    const requestId = lastMessage(sender, "join-request")!.requestId;
    await send(registry, sender, {
      type: "approve-join",
      requestId,
      approved: true,
    });

    expect(store.extensions).toBe(1);
    await send(registry, receiver, { type: "request-recovery" });
    expect(lastMessage(sender, "recovery-requested")).toEqual({
      type: "recovery-requested",
    });

    await send(registry, sender, { type: "leave" });
  });

  it("rate-limits room creation by source address", async () => {
    const store = new TestStore();
    const registry = new RoomRegistry(store);
    let last: TestSocket | undefined;
    for (let index = 0; index < 11; index += 1) {
      const socket = new TestSocket();
      registry.register(asSocket(socket), "198.51.100.9");
      await send(registry, socket, {
        type: "create-room",
        deviceName: `Sender ${index}`,
      });
      if (lastMessage(socket, "room-created"))
        await send(registry, socket, { type: "leave" });
      last = socket;
    }

    expect(lastMessage(last!, "error")).toMatchObject({
      type: "error",
      code: "RATE_LIMITED",
    });
  });
});
