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
  STUN_URLS: z
    .string()
    .default(
      "stun:stun.l.google.com:19302,stun:stun1.l.google.com:19302,stun:stun2.l.google.com:19302",
    ),
  TURN_ENABLED: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
  TURN_URLS: z.string().default(""),
  TURN_SECRET: z.string().min(32).optional(),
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
  PENDING_APPROVAL_SECONDS: z.coerce
    .number()
    .int()
    .min(15)
    .max(300)
    .default(60),
  WS_MESSAGES_PER_MINUTE: z.coerce
    .number()
    .int()
    .min(60)
    .max(10_000)
    .default(240),
  WS_CONNECTIONS_PER_IP: z.coerce
    .number()
    .int()
    .min(2)
    .max(10_000)
    .default(256),
  WS_MAX_CONNECTIONS: z.coerce
    .number()
    .int()
    .min(100)
    .max(1_000_000)
    .default(20_000),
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

if (config.TURN_ENABLED && config.turnUrls.length > 0 && !config.TURN_SECRET) {
  throw new Error("TURN_SECRET is required when TURN_URLS is configured");
}

if (
  config.NODE_ENV === "production" &&
  new URL(config.PUBLIC_URL).protocol !== "https:"
) {
  throw new Error("PUBLIC_URL must use HTTPS in production");
}
