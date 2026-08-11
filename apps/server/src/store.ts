import { randomUUID } from "node:crypto";
import { Redis } from "ioredis";
import {
  MAX_SIGNAL_BYTES,
  parseServerMessage,
  type ServerMessage,
} from "@transfer/protocol";
import { z } from "zod";

export type RoomRole = "sender" | "receiver" | "pending";

export type SocketEndpoint = {
  instanceId: string;
  connectionId: string;
  onlineUntil: number;
};

export type StoredPeer = {
  deviceName: string;
  sessionToken: string;
  publicKey: string;
  endpoint?: SocketEndpoint;
  disconnectedAt?: number;
};

export type StoredPendingPeer = StoredPeer & {
  requestId: string;
  approvalExpiresAt: number;
};

export type StoredRoom = {
  code: string;
  expiresAt: number;
  sender: StoredPeer;
  pending?: StoredPendingPeer;
  receiver?: StoredPeer;
  relay?: {
    requestedBy: "sender" | "receiver";
    senderApproved: boolean;
    receiverApproved: boolean;
    senderReady: boolean;
    receiverReady: boolean;
    enabled: boolean;
  };
};

export type RoutedEvent = {
  connectionId: string;
  message?: ServerMessage;
  bind?: {
    roomCode: string;
    role: RoomRole;
    sessionToken: string;
  };
  close?: { code: number; reason: string };
};

type EventHandler = (event: RoutedEvent) => void;

const endpointSchema = z
  .object({
    instanceId: z.string().min(1).max(128),
    connectionId: z.string().min(1).max(128),
    onlineUntil: z.number().int().nonnegative(),
  })
  .strict();
const peerSchema = z
  .object({
    deviceName: z.string().min(1).max(48),
    sessionToken: z.string().regex(/^[A-Za-z0-9_-]{32,128}$/u),
    publicKey: z.string().regex(/^[A-Za-z0-9_-]{87}$/u),
    endpoint: endpointSchema.optional(),
    disconnectedAt: z.number().int().nonnegative().optional(),
  })
  .strict();
const pendingPeerSchema = peerSchema.extend({
  requestId: z.string().regex(/^[A-Za-z0-9_-]{32,128}$/u),
  approvalExpiresAt: z.number().int().nonnegative(),
});
const relaySchema = z
  .object({
    requestedBy: z.enum(["sender", "receiver"]),
    senderApproved: z.boolean(),
    receiverApproved: z.boolean(),
    senderReady: z.boolean(),
    receiverReady: z.boolean(),
    enabled: z.boolean(),
  })
  .strict();
const roomSchema = z
  .object({
    code: z.string().regex(/^\d{6}$/u),
    expiresAt: z.number().int().nonnegative(),
    sender: peerSchema,
    pending: pendingPeerSchema.optional(),
    receiver: peerSchema.optional(),
    relay: relaySchema.optional(),
  })
  .strict();
const routedEventSchema = z
  .object({
    connectionId: z.string().min(1).max(128),
    message: z.unknown().optional(),
    bind: z
      .object({
        roomCode: z.string().regex(/^\d{6}$/u),
        role: z.enum(["sender", "receiver", "pending"]),
        sessionToken: z.string().regex(/^[A-Za-z0-9_-]{32,128}$/u),
      })
      .strict()
      .optional(),
    close: z
      .object({
        code: z.number().int().min(1000).max(4999),
        reason: z.string().max(512),
      })
      .strict()
      .optional(),
  })
  .strict();

function parseRoutedEvent(payload: string): RoutedEvent {
  if (Buffer.byteLength(payload) > MAX_SIGNAL_BYTES + 2_048)
    throw new Error("Internal routing event is too large");
  const parsed = routedEventSchema.parse(JSON.parse(payload));
  const event: RoutedEvent = { connectionId: parsed.connectionId };
  if (parsed.message !== undefined)
    event.message = parseServerMessage(JSON.stringify(parsed.message));
  if (parsed.bind) event.bind = parsed.bind;
  if (parsed.close) event.close = parsed.close;
  return event;
}

function parseStoredRoom(payload: string): StoredRoom {
  const parsed = roomSchema.parse(JSON.parse(payload));
  const peer = (value: z.infer<typeof peerSchema>): StoredPeer => ({
    deviceName: value.deviceName,
    sessionToken: value.sessionToken,
    publicKey: value.publicKey,
    ...(value.endpoint ? { endpoint: value.endpoint } : {}),
    ...(value.disconnectedAt === undefined
      ? {}
      : { disconnectedAt: value.disconnectedAt }),
  });
  return {
    code: parsed.code,
    expiresAt: parsed.expiresAt,
    sender: peer(parsed.sender),
    ...(parsed.receiver ? { receiver: peer(parsed.receiver) } : {}),
    ...(parsed.relay ? { relay: parsed.relay } : {}),
    ...(parsed.pending
      ? {
          pending: {
            ...peer(parsed.pending),
            requestId: parsed.pending.requestId,
            approvalExpiresAt: parsed.pending.approvalExpiresAt,
          },
        }
      : {}),
  };
}

export interface RoomStore {
  claimCode(code: string, ttlSeconds: number): Promise<boolean>;
  extendCode(code: string, ttlSeconds: number): Promise<boolean>;
  deleteCode(code: string): Promise<void>;
  readRoom(code: string): Promise<StoredRoom | undefined>;
  writeRoom(room: StoredRoom, ttlSeconds: number): Promise<void>;
  deleteRoom(code: string): Promise<void>;
  readSession(token: string): Promise<string | undefined>;
  writeSession(token: string, code: string, ttlSeconds: number): Promise<void>;
  deleteSession(token: string): Promise<void>;
  withRoomLock<T>(code: string, action: () => Promise<T>): Promise<T>;
  publish(instanceId: string, event: RoutedEvent): Promise<void>;
  subscribe(
    instanceId: string,
    handler: EventHandler,
  ): Promise<() => Promise<void>>;
  allowAttempt(
    key: string,
    limit: number,
    ttlSeconds: number,
  ): Promise<boolean>;
  ping(): Promise<void>;
  close(): Promise<void>;
}

const key = {
  code: (code: string) => `transfer-anywhere:room-code:${code}`,
  room: (code: string) => `transfer-anywhere:room:${code}`,
  session: (token: string) => `transfer-anywhere:session:${token}`,
  lock: (code: string) => `transfer-anywhere:lock:${code}`,
  events: (instanceId: string) => `transfer-anywhere:events:${instanceId}`,
  attempt: (attemptKey: string) => `transfer-anywhere:rate:${attemptKey}`,
};

class RedisRoomStore implements RoomStore {
  private readonly subscriber: Redis;
  private readonly handlers = new Map<string, EventHandler>();

  constructor(private readonly redis: Redis) {
    this.subscriber = redis.duplicate({
      maxRetriesPerRequest: null,
      enableOfflineQueue: true,
      lazyConnect: true,
    });
    this.subscriber.on("message", (channel, payload) => {
      const handler = this.handlers.get(channel);
      if (!handler) return;
      try {
        handler(parseRoutedEvent(payload));
      } catch {
        // Invalid internal events are dropped instead of reaching a browser.
      }
    });
  }

  async claimCode(code: string, ttlSeconds: number): Promise<boolean> {
    return (
      (await this.redis.set(key.code(code), "1", "EX", ttlSeconds, "NX")) ===
      "OK"
    );
  }

  async deleteCode(code: string): Promise<void> {
    await this.redis.del(key.code(code));
  }

  async extendCode(code: string, ttlSeconds: number): Promise<boolean> {
    return (await this.redis.expire(key.code(code), ttlSeconds)) === 1;
  }

  async readRoom(code: string): Promise<StoredRoom | undefined> {
    const value = await this.redis.get(key.room(code));
    if (!value) return undefined;
    try {
      return parseStoredRoom(value);
    } catch {
      return undefined;
    }
  }

  async writeRoom(room: StoredRoom, ttlSeconds: number): Promise<void> {
    await this.redis.set(
      key.room(room.code),
      JSON.stringify(room),
      "EX",
      ttlSeconds,
    );
  }

  async deleteRoom(code: string): Promise<void> {
    await this.redis.del(key.room(code), key.code(code));
  }

  async readSession(token: string): Promise<string | undefined> {
    const value = await this.redis.get(key.session(token));
    return value && /^\d{6}$/u.test(value) ? value : undefined;
  }

  async writeSession(
    token: string,
    code: string,
    ttlSeconds: number,
  ): Promise<void> {
    await this.redis.set(key.session(token), code, "EX", ttlSeconds);
  }

  async deleteSession(token: string): Promise<void> {
    await this.redis.del(key.session(token));
  }

  async withRoomLock<T>(code: string, action: () => Promise<T>): Promise<T> {
    const lockKey = key.lock(code);
    const owner = randomUUID();
    const deadline = Date.now() + 3_000;
    while ((await this.redis.set(lockKey, owner, "PX", 5_000, "NX")) !== "OK") {
      if (Date.now() >= deadline)
        throw new Error("Room coordination is temporarily busy");
      await new Promise<void>((resolve) =>
        setTimeout(resolve, 15 + Math.floor(Math.random() * 20)),
      );
    }
    try {
      return await action();
    } finally {
      await this.redis
        .eval(
          "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end",
          1,
          lockKey,
          owner,
        )
        .catch(() => undefined);
    }
  }

  async publish(instanceId: string, event: RoutedEvent): Promise<void> {
    await this.redis.publish(key.events(instanceId), JSON.stringify(event));
  }

  async subscribe(
    instanceId: string,
    handler: EventHandler,
  ): Promise<() => Promise<void>> {
    if (this.subscriber.status === "wait") await this.subscriber.connect();
    const channel = key.events(instanceId);
    this.handlers.set(channel, handler);
    await this.subscriber.subscribe(channel);
    return async () => {
      this.handlers.delete(channel);
      await this.subscriber.unsubscribe(channel);
    };
  }

  async allowAttempt(
    attemptKey: string,
    limit: number,
    ttlSeconds: number,
  ): Promise<boolean> {
    const attempt = key.attempt(attemptKey);
    const count = await this.redis.incr(attempt);
    if (count === 1) await this.redis.expire(attempt, ttlSeconds);
    return count <= limit;
  }

  async ping(): Promise<void> {
    await Promise.all([this.redis.ping(), this.subscriber.ping()]);
  }

  async close(): Promise<void> {
    this.handlers.clear();
    await Promise.allSettled([this.subscriber.quit(), this.redis.quit()]);
  }
}

export class MemoryRoomStore implements RoomStore {
  private readonly codes = new Map<string, number>();
  private readonly rooms = new Map<
    string,
    { value: StoredRoom; expiresAt: number }
  >();
  private readonly sessions = new Map<
    string,
    { code: string; expiresAt: number }
  >();
  private readonly attempts = new Map<
    string,
    { count: number; expiresAt: number }
  >();
  private readonly locks = new Map<string, Promise<void>>();
  private readonly handlers = new Map<string, Set<EventHandler>>();

  async claimCode(code: string, ttlSeconds: number): Promise<boolean> {
    const expiry = this.codes.get(code);
    if (expiry && expiry > Date.now()) return false;
    this.codes.set(code, Date.now() + ttlSeconds * 1_000);
    return true;
  }

  async deleteCode(code: string): Promise<void> {
    this.codes.delete(code);
  }

  async extendCode(code: string, ttlSeconds: number): Promise<boolean> {
    if (!this.codes.has(code)) return false;
    this.codes.set(code, Date.now() + ttlSeconds * 1_000);
    return true;
  }

  async readRoom(code: string): Promise<StoredRoom | undefined> {
    const entry = this.rooms.get(code);
    if (!entry || entry.expiresAt <= Date.now()) {
      this.rooms.delete(code);
      return undefined;
    }
    return structuredClone(entry.value);
  }

  async writeRoom(room: StoredRoom, ttlSeconds: number): Promise<void> {
    this.rooms.set(room.code, {
      value: structuredClone(room),
      expiresAt: Date.now() + ttlSeconds * 1_000,
    });
  }

  async deleteRoom(code: string): Promise<void> {
    this.rooms.delete(code);
    this.codes.delete(code);
  }

  async readSession(token: string): Promise<string | undefined> {
    const entry = this.sessions.get(token);
    if (!entry || entry.expiresAt <= Date.now()) {
      this.sessions.delete(token);
      return undefined;
    }
    return entry.code;
  }

  async writeSession(
    token: string,
    code: string,
    ttlSeconds: number,
  ): Promise<void> {
    this.sessions.set(token, {
      code,
      expiresAt: Date.now() + ttlSeconds * 1_000,
    });
  }

  async deleteSession(token: string): Promise<void> {
    this.sessions.delete(token);
  }

  async withRoomLock<T>(code: string, action: () => Promise<T>): Promise<T> {
    const previous = this.locks.get(code) ?? Promise.resolve();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const tail = previous.then(() => gate);
    this.locks.set(code, tail);
    await previous;
    try {
      return await action();
    } finally {
      release();
      if (this.locks.get(code) === tail) this.locks.delete(code);
    }
  }

  async publish(instanceId: string, event: RoutedEvent): Promise<void> {
    for (const handler of this.handlers.get(instanceId) ?? [])
      queueMicrotask(() => handler(structuredClone(event)));
  }

  async subscribe(
    instanceId: string,
    handler: EventHandler,
  ): Promise<() => Promise<void>> {
    const handlers = this.handlers.get(instanceId) ?? new Set<EventHandler>();
    handlers.add(handler);
    this.handlers.set(instanceId, handlers);
    return async () => {
      handlers.delete(handler);
      if (handlers.size === 0) this.handlers.delete(instanceId);
    };
  }

  async allowAttempt(
    attemptKey: string,
    limit: number,
    ttlSeconds: number,
  ): Promise<boolean> {
    const current = this.attempts.get(attemptKey);
    const value =
      !current || current.expiresAt <= Date.now()
        ? { count: 1, expiresAt: Date.now() + ttlSeconds * 1_000 }
        : { ...current, count: current.count + 1 };
    this.attempts.set(attemptKey, value);
    return value.count <= limit;
  }

  async ping(): Promise<void> {}

  async close(): Promise<void> {
    this.codes.clear();
    this.rooms.clear();
    this.sessions.clear();
    this.attempts.clear();
    this.handlers.clear();
  }
}

export async function createRoomStore(
  redisUrl: string,
  production: boolean,
): Promise<RoomStore> {
  if (redisUrl === "memory://") {
    if (production)
      throw new Error("REDIS_URL=memory:// is not allowed in production");
    return new MemoryRoomStore();
  }
  const redis = new Redis(redisUrl, {
    maxRetriesPerRequest: 2,
    enableOfflineQueue: false,
    lazyConnect: true,
  });
  await redis.connect();
  await redis.ping();
  return new RedisRoomStore(redis);
}
