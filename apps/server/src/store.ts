import { Redis } from "ioredis";

export interface RoomStore {
  claimCode(code: string, ttlSeconds: number): Promise<boolean>;
  extendCode(code: string, ttlSeconds: number): Promise<boolean>;
  deleteCode(code: string): Promise<void>;
  allowAttempt(
    key: string,
    limit: number,
    ttlSeconds: number,
  ): Promise<boolean>;
  ping(): Promise<void>;
  close(): Promise<void>;
}

class RedisRoomStore implements RoomStore {
  constructor(private readonly redis: Redis) {}

  async claimCode(code: string, ttlSeconds: number): Promise<boolean> {
    return (
      (await this.redis.set(
        `room-code:${code}`,
        "1",
        "EX",
        ttlSeconds,
        "NX",
      )) === "OK"
    );
  }

  async deleteCode(code: string): Promise<void> {
    await this.redis.del(`room-code:${code}`);
  }

  async extendCode(code: string, ttlSeconds: number): Promise<boolean> {
    return (await this.redis.expire(`room-code:${code}`, ttlSeconds)) === 1;
  }

  async allowAttempt(
    key: string,
    limit: number,
    ttlSeconds: number,
  ): Promise<boolean> {
    const count = await this.redis.incr(`join-rate:${key}`);
    if (count === 1) await this.redis.expire(`join-rate:${key}`, ttlSeconds);
    return count <= limit;
  }

  async ping(): Promise<void> {
    await this.redis.ping();
  }

  async close(): Promise<void> {
    await this.redis.quit();
  }
}

class MemoryRoomStore implements RoomStore {
  private readonly codes = new Map<string, number>();
  private readonly attempts = new Map<
    string,
    { count: number; expiresAt: number }
  >();

  async claimCode(code: string, ttlSeconds: number): Promise<boolean> {
    const expiry = this.codes.get(code);
    if (expiry && expiry > Date.now()) return false;
    this.codes.set(code, Date.now() + ttlSeconds * 1000);
    return true;
  }

  async deleteCode(code: string): Promise<void> {
    this.codes.delete(code);
  }

  async extendCode(code: string, ttlSeconds: number): Promise<boolean> {
    if (!this.codes.has(code)) return false;
    this.codes.set(code, Date.now() + ttlSeconds * 1000);
    return true;
  }

  async allowAttempt(
    key: string,
    limit: number,
    ttlSeconds: number,
  ): Promise<boolean> {
    const current = this.attempts.get(key);
    const value =
      !current || current.expiresAt <= Date.now()
        ? { count: 1, expiresAt: Date.now() + ttlSeconds * 1000 }
        : { ...current, count: current.count + 1 };
    this.attempts.set(key, value);
    return value.count <= limit;
  }

  async ping(): Promise<void> {}

  async close(): Promise<void> {
    this.codes.clear();
    this.attempts.clear();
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
