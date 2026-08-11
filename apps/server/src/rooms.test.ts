import type { ClientMessage, ServerMessage } from "@transfer/protocol";
import { describe, expect, it } from "vitest";
import type { WebSocket } from "ws";
import { RoomRegistry } from "./rooms.js";
import { MemoryRoomStore } from "./store.js";

const PUBLIC_KEY_A = "A".repeat(87);
const PUBLIC_KEY_B = "B".repeat(87);

class TestSocket {
  readyState = 1;
  readonly messages: ServerMessage[] = [];
  readonly closeReasons: string[] = [];

  send(payload: string): void {
    this.messages.push(JSON.parse(payload) as ServerMessage);
  }

  close(_code?: number, reason?: string): void {
    this.readyState = 3;
    if (reason) this.closeReasons.push(reason);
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
    const store = new MemoryRoomStore();
    const registry = new RoomRegistry(store);
    await registry.start();
    const sender = new TestSocket();
    const receiver = new TestSocket();
    registry.register(asSocket(sender), "192.0.2.1");
    registry.register(asSocket(receiver), "192.0.2.2");

    await send(registry, sender, {
      type: "create-room",
      deviceName: "Sender",
      publicKey: PUBLIC_KEY_A,
    });
    const code = lastMessage(sender, "room-created")!.code;
    await send(registry, receiver, {
      type: "join-room",
      code,
      deviceName: "Receiver",
      publicKey: PUBLIC_KEY_B,
    });
    const requestId = lastMessage(sender, "join-request")!.requestId;
    await send(registry, sender, {
      type: "approve-join",
      requestId,
      approved: true,
    });

    await send(registry, receiver, { type: "request-recovery" });
    expect(lastMessage(sender, "recovery-requested")).toEqual({
      type: "recovery-requested",
    });

    await send(registry, sender, { type: "leave" });
    await registry.close();
    await store.close();
  });

  it("rate-limits room creation by source address", async () => {
    const store = new MemoryRoomStore();
    const registry = new RoomRegistry(store);
    await registry.start();
    let last: TestSocket | undefined;
    for (let index = 0; index < 11; index += 1) {
      const socket = new TestSocket();
      registry.register(asSocket(socket), "198.51.100.9");
      await send(registry, socket, {
        type: "create-room",
        deviceName: `Sender ${index}`,
        publicKey: PUBLIC_KEY_A,
      });
      if (lastMessage(socket, "room-created"))
        await send(registry, socket, { type: "leave" });
      last = socket;
    }

    expect(lastMessage(last!, "error")).toMatchObject({
      type: "error",
      code: "RATE_LIMITED",
    });
    await registry.close();
    await store.close();
  });

  it("rotates resumed sessions and rejects messages from the replaced socket", async () => {
    const store = new MemoryRoomStore();
    const registry = new RoomRegistry(store);
    await registry.start();
    const sender = new TestSocket();
    const receiver = new TestSocket();
    registry.register(asSocket(sender), "192.0.2.10");
    registry.register(asSocket(receiver), "192.0.2.11");

    await send(registry, sender, {
      type: "create-room",
      deviceName: "Sender",
      publicKey: PUBLIC_KEY_A,
    });
    const code = lastMessage(sender, "room-created")!.code;
    await send(registry, receiver, {
      type: "join-room",
      code,
      deviceName: "Receiver",
      publicKey: PUBLIC_KEY_B,
    });
    const pending = lastMessage(receiver, "join-pending")!;
    const replacement = new TestSocket();
    registry.register(asSocket(replacement), "192.0.2.11");
    await send(registry, replacement, {
      type: "resume",
      sessionToken: pending.sessionToken,
    });

    expect(receiver.closeReasons).toContain("Session resumed elsewhere");
    expect(lastMessage(replacement, "resumed")!.sessionToken).not.toBe(
      pending.sessionToken,
    );
    // Simulate a message already queued before the replaced transport closed.
    receiver.readyState = 1;
    await send(registry, receiver, { type: "request-recovery" });
    expect(lastMessage(receiver, "error")).toMatchObject({
      code: "NOT_AUTHORIZED",
    });
    await send(registry, sender, { type: "leave" });
    await registry.close();
    await store.close();
  });

  it("issues ICE configuration only after sender approval", async () => {
    const store = new MemoryRoomStore();
    const registry = new RoomRegistry(store);
    await registry.start();
    const sender = new TestSocket();
    const receiver = new TestSocket();
    registry.register(asSocket(sender), "192.0.2.20");
    registry.register(asSocket(receiver), "192.0.2.21");
    await send(registry, sender, {
      type: "create-room",
      deviceName: "Sender",
      publicKey: PUBLIC_KEY_A,
    });
    const code = lastMessage(sender, "room-created")!.code;
    await send(registry, receiver, {
      type: "join-room",
      code,
      deviceName: "Receiver",
      publicKey: PUBLIC_KEY_B,
    });
    const requestId = lastMessage(sender, "join-request")!.requestId;
    expect(sender.messages.some((message) => "ice" in message)).toBe(false);
    await send(registry, sender, {
      type: "approve-join",
      requestId,
      approved: true,
    });
    expect(lastMessage(sender, "peer-approved")!.ice.iceServers).toBeDefined();
    expect(lastMessage(sender, "peer-approved")!.ice.policy).toBe("direct");
    expect(lastMessage(sender, "peer-approved")!.ice.relayAvailable).toBe(
      false,
    );
    expect(
      lastMessage(sender, "peer-approved")!.ice.iceServers.every(
        (server) => !server.credential,
      ),
    ).toBe(true);
    expect(
      lastMessage(receiver, "peer-approved")!.ice.iceServers,
    ).toBeDefined();
    await send(registry, sender, { type: "relay-choice", approved: true });
    expect(lastMessage(sender, "error")).toMatchObject({
      code: "RELAY_DISABLED",
    });
    expect((await store.readRoom(code))?.relay).toBeUndefined();
    await send(registry, sender, { type: "leave" });
    await registry.close();
    await store.close();
  });

  it("withholds TURN credentials until both peers consent and prepare", async () => {
    const store = new MemoryRoomStore();
    const direct = () => ({
      iceServers: [{ urls: ["stun:stun.example.test"] }],
      expiresAt: Date.now() + 60_000,
    });
    const relay = () => ({
      iceServers: [
        {
          urls: ["turn:turn.example.test"],
          username: "temporary-user",
          credential: "temporary-secret",
        },
      ],
      expiresAt: Date.now() + 60_000,
    });
    const registry = new RoomRegistry(
      store,
      "relay-test",
      { direct, relay },
      true,
    );
    await registry.start();
    const sender = new TestSocket();
    const receiver = new TestSocket();
    registry.register(asSocket(sender), "192.0.2.30");
    registry.register(asSocket(receiver), "198.51.100.30");

    await send(registry, sender, {
      type: "create-room",
      deviceName: "Sender",
      publicKey: PUBLIC_KEY_A,
    });
    const code = lastMessage(sender, "room-created")!.code;
    await send(registry, receiver, {
      type: "join-room",
      code,
      deviceName: "Receiver",
      publicKey: PUBLIC_KEY_B,
    });
    await send(registry, sender, {
      type: "approve-join",
      requestId: lastMessage(sender, "join-request")!.requestId,
      approved: true,
    });

    expect(lastMessage(sender, "peer-approved")!.ice).toMatchObject({
      policy: "direct",
      iceServers: [{ urls: ["stun:stun.example.test"] }],
    });
    await send(registry, sender, { type: "relay-choice", approved: true });
    expect(lastMessage(receiver, "relay-requested")).toMatchObject({
      peerName: "Sender",
    });
    expect(lastMessage(sender, "relay-preparing")).toBeUndefined();

    await send(registry, receiver, { type: "relay-choice", approved: true });
    expect(lastMessage(sender, "relay-preparing")!.ice).toMatchObject({
      policy: "relay",
      iceServers: [{ credential: "temporary-secret" }],
    });
    expect(lastMessage(receiver, "relay-preparing")!.ice.policy).toBe("relay");

    await send(registry, sender, { type: "relay-ready" });
    expect(lastMessage(sender, "relay-switch")).toBeUndefined();
    await send(registry, receiver, { type: "relay-ready" });
    expect(lastMessage(sender, "relay-switch")).toBeDefined();
    expect(lastMessage(receiver, "relay-switch")).toBeDefined();
    expect((await store.readRoom(code))?.relay?.enabled).toBe(true);

    await send(registry, sender, { type: "leave" });
    await registry.close();
    await store.close();
  });

  it("pairs and routes encrypted signaling across independent app instances", async () => {
    const store = new MemoryRoomStore();
    const senderRegistry = new RoomRegistry(store, "instance-a");
    const receiverRegistry = new RoomRegistry(store, "instance-b");
    await Promise.all([senderRegistry.start(), receiverRegistry.start()]);
    const sender = new TestSocket();
    const receiver = new TestSocket();
    senderRegistry.register(asSocket(sender), "198.51.100.1");
    receiverRegistry.register(asSocket(receiver), "203.0.113.2");

    await send(senderRegistry, sender, {
      type: "create-room",
      deviceName: "Sender",
      publicKey: PUBLIC_KEY_A,
    });
    const code = lastMessage(sender, "room-created")!.code;
    await send(receiverRegistry, receiver, {
      type: "join-room",
      code,
      deviceName: "Receiver",
      publicKey: PUBLIC_KEY_B,
    });
    await flushEvents();
    const requestId = lastMessage(sender, "join-request")!.requestId;
    await send(senderRegistry, sender, {
      type: "approve-join",
      requestId,
      approved: true,
    });
    await flushEvents();
    expect(lastMessage(receiver, "peer-approved")?.role).toBe("receiver");

    const payload = "A".repeat(40);
    await send(senderRegistry, sender, { type: "signal", payload });
    await flushEvents();
    expect(lastMessage(receiver, "signal")).toEqual({
      type: "signal",
      payload,
    });

    await send(receiverRegistry, receiver, { type: "request-recovery" });
    await flushEvents();
    expect(lastMessage(sender, "recovery-requested")).toBeDefined();
    await send(senderRegistry, sender, { type: "leave" });
    await Promise.all([senderRegistry.close(), receiverRegistry.close()]);
    await store.close();
  });

  it("coordinates 1,000 simultaneous pairs across four app instances", async () => {
    const store = new MemoryRoomStore();
    const registries = Array.from(
      { length: 4 },
      (_, index) => new RoomRegistry(store, `load-instance-${index}`),
    );
    await Promise.all(registries.map((registry) => registry.start()));
    const pairs = Array.from({ length: 1_000 }, (_, index) => {
      const sender = new TestSocket();
      const receiver = new TestSocket();
      const senderRegistry = registries[index % registries.length]!;
      const receiverRegistry = registries[(index + 1) % registries.length]!;
      senderRegistry.register(
        asSocket(sender),
        `10.${Math.floor(index / 250)}.${index % 250}.1`,
      );
      receiverRegistry.register(
        asSocket(receiver),
        `172.${Math.floor(index / 250) + 16}.${index % 250}.2`,
      );
      return { sender, receiver, senderRegistry, receiverRegistry };
    });

    await Promise.all(
      pairs.map(({ sender, senderRegistry }) =>
        send(senderRegistry, sender, {
          type: "create-room",
          deviceName: "Sender",
          publicKey: PUBLIC_KEY_A,
        }),
      ),
    );
    await Promise.all(
      pairs.map(({ sender, receiver, receiverRegistry }) =>
        send(receiverRegistry, receiver, {
          type: "join-room",
          code: lastMessage(sender, "room-created")!.code,
          deviceName: "Receiver",
          publicKey: PUBLIC_KEY_B,
        }),
      ),
    );
    await flushEvents();
    await Promise.all(
      pairs.map(({ sender, senderRegistry }) =>
        send(senderRegistry, sender, {
          type: "approve-join",
          requestId: lastMessage(sender, "join-request")!.requestId,
          approved: true,
        }),
      ),
    );
    await flushEvents();

    expect(
      pairs.every(
        ({ sender, receiver }) =>
          lastMessage(sender, "peer-approved")?.role === "sender" &&
          lastMessage(receiver, "peer-approved")?.role === "receiver",
      ),
    ).toBe(true);
    await Promise.all(registries.map((registry) => registry.close()));
    await store.close();
  }, 20_000);
});

function flushEvents(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}
