import { z } from "zod";

const schema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
  HOST: z.string().default("0.0.0.0"),
  PORT: z.coerce.number().int().min(1).max(65_535).default(3000),
  REDIS_URL: z.string().url().default("redis://127.0.0.1:6379"),
  PUBLIC_URL: z.string().url().default("http://localhost:5173"),
  ALLOWED_ORIGINS: z
    .string()
    .default("http://localhost:5173,http://localhost:3000"),
  STATIC_DIR: z.string().optional(),
  STUN_URLS: z.string().default("stun:stun.l.google.com:19302"),
  TURN_URLS: z.string().default(""),
  TURN_SECRET: z.string().min(24).optional(),
  ROOM_TTL_SECONDS: z.coerce.number().int().min(60).max(3600).default(600),
  JOIN_ATTEMPTS_PER_MINUTE: z.coerce.number().int().min(1).max(100).default(20),
  CREATE_ATTEMPTS_PER_MINUTE: z.coerce
    .number()
    .int()
    .min(1)
    .max(100)
    .default(10),
  PEER_RECONNECT_GRACE_SECONDS: z.coerce
    .number()
    .int()
    .min(15)
    .max(600)
    .default(120),
  LOG_LEVEL: z
    .enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"])
    .default("info"),
});

const parsed = schema.parse(process.env);

export const config = {
  ...parsed,
  allowedOrigins: new Set(
    parsed.ALLOWED_ORIGINS.split(",")
      .map((value) => value.trim())
      .filter(Boolean),
  ),
  stunUrls: parsed.STUN_URLS.split(",")
    .map((value) => value.trim())
    .filter(Boolean),
  turnUrls: parsed.TURN_URLS.split(",")
    .map((value) => value.trim())
    .filter(Boolean),
};

if (config.turnUrls.length > 0 && !config.TURN_SECRET) {
  throw new Error("TURN_SECRET is required when TURN_URLS is configured");
}
