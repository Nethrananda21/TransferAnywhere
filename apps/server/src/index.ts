import { existsSync } from "node:fs";
import { resolve } from "node:path";
import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import fastifyStatic from "@fastify/static";
import websocket from "@fastify/websocket";
import Fastify from "fastify";
import { MAX_SIGNAL_BYTES, parseClientMessage } from "@transfer/protocol";
import { config } from "./config.js";
import {
  ConcurrentPollError,
  HttpSignalingConnection,
  SignalingBacklogError,
} from "./http-signaling.js";
import { RoomRegistry } from "./rooms.js";
import { createRoomStore } from "./store.js";

const app = Fastify({
  logger: { level: config.LOG_LEVEL },
  bodyLimit: 16 * 1024,
  trustProxy: true,
  requestTimeout: 10_000,
});

const store = await createRoomStore(
  config.REDIS_URL,
  config.NODE_ENV === "production",
);
const rooms = new RoomRegistry(store);
await rooms.start();
let activeSignalingConnections = 0;
const signalingConnectionsByIp = new Map<string, number>();
const httpSignalingConnections = new Map<string, HttpSignalingConnection>();
const HTTP_SIGNAL_SESSION = /^[A-Za-z0-9_-]{43}$/u;
// Restrictive institutional proxies commonly terminate otherwise valid HTTP
// requests around 5-10 seconds. Keep the fallback below that boundary; normal
// networks continue to use the persistent WebSocket transport.
const HTTP_POLL_TIMEOUT_MS = 4_000;
const HTTP_SESSION_IDLE_MS = 45_000;

function capacityError(ip: string): string | undefined {
  if (activeSignalingConnections >= config.WS_MAX_CONNECTIONS)
    return "Signaling service is at capacity";
  if ((signalingConnectionsByIp.get(ip) ?? 0) >= config.WS_CONNECTIONS_PER_IP)
    return "Too many connections from this network";
  return undefined;
}

function trackConnectionOpened(ip: string): void {
  activeSignalingConnections += 1;
  signalingConnectionsByIp.set(ip, (signalingConnectionsByIp.get(ip) ?? 0) + 1);
}

function trackConnectionClosed(ip: string): void {
  activeSignalingConnections = Math.max(0, activeSignalingConnections - 1);
  const remaining = (signalingConnectionsByIp.get(ip) ?? 1) - 1;
  if (remaining <= 0) signalingConnectionsByIp.delete(ip);
  else signalingConnectionsByIp.set(ip, remaining);
}

function signalingSessionId(
  value: string | string[] | undefined,
): string | undefined {
  return typeof value === "string" && HTTP_SIGNAL_SESSION.test(value)
    ? value
    : undefined;
}

function allowedOrigin(origin: string | undefined): boolean {
  return Boolean(origin && config.allowedOrigins.has(origin));
}

await app.register(helmet, {
  global: true,
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      connectSrc: ["'self'", "ws:", "wss:"],
      imgSrc: ["'self'", "data:", "blob:"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      workerSrc: ["'self'", "blob:"],
      objectSrc: ["'none'"],
      frameAncestors: ["'none'"],
      scriptSrc: ["'self'", "'wasm-unsafe-eval'"],
      upgradeInsecureRequests: config.NODE_ENV === "production" ? [] : null,
    },
  },
  crossOriginEmbedderPolicy: false,
});

await app.register(cors, {
  origin(origin, callback) {
    if (!origin || config.allowedOrigins.has(origin)) callback(null, true);
    else callback(null, false);
  },
  methods: ["GET", "POST", "DELETE"],
});

await app.register(websocket, {
  options: { maxPayload: MAX_SIGNAL_BYTES, perMessageDeflate: false },
});

app.get("/api/health", { logLevel: "silent" }, async (_request, reply) => {
  try {
    await store.ping();
    return {
      status: "ok",
      roomStore: "ok",
      activeSignalingConnections,
      uptimeSeconds: Math.floor(process.uptime()),
    };
  } catch {
    return reply
      .code(503)
      .send({ status: "degraded", roomStore: "unavailable" });
  }
});

app.post("/api/signaling/open", async (request, reply) => {
  if (!allowedOrigin(request.headers.origin))
    return reply.code(403).send({ error: "Origin not allowed" });
  const sessionId = signalingSessionId(request.headers["x-signal-session"]);
  if (!sessionId)
    return reply.code(400).send({ error: "Invalid signaling session" });
  if (httpSignalingConnections.has(sessionId))
    return reply.code(409).send({ error: "Signaling session already exists" });
  const unavailable = capacityError(request.ip);
  if (unavailable) return reply.code(503).send({ error: unavailable });

  const connection = new HttpSignalingConnection(
    sessionId,
    request.ip,
    (closed) => {
      if (httpSignalingConnections.get(sessionId) !== closed) return;
      httpSignalingConnections.delete(sessionId);
      trackConnectionClosed(closed.ip);
      void rooms.disconnect(closed);
    },
  );
  httpSignalingConnections.set(sessionId, connection);
  trackConnectionOpened(request.ip);
  rooms.register(connection, request.ip);
  return reply
    .header("Cache-Control", "no-store")
    .code(201)
    .send({ status: "open" });
});

app.post(
  "/api/signaling/messages",
  { bodyLimit: MAX_SIGNAL_BYTES + 1024 },
  async (request, reply) => {
    if (!allowedOrigin(request.headers.origin))
      return reply.code(403).send({ error: "Origin not allowed" });
    const sessionId = signalingSessionId(request.headers["x-signal-session"]);
    const connection = sessionId
      ? httpSignalingConnections.get(sessionId)
      : undefined;
    if (!connection)
      return reply.code(404).send({ error: "Signaling session not found" });
    connection.touch();
    if (!connection.allowMessage(config.WS_MESSAGES_PER_MINUTE)) {
      connection.close(1008, "Message rate limit exceeded");
      return reply.code(429).send({ error: "Message rate limit exceeded" });
    }
    const body = request.body as { message?: unknown } | undefined;
    if (typeof body?.message !== "string")
      return reply.code(400).send({ error: "Invalid signaling message" });

    let message: ReturnType<typeof parseClientMessage>;
    try {
      message = parseClientMessage(body.message);
      connection.parseErrors = 0;
    } catch {
      connection.parseErrors += 1;
      connection.send(
        JSON.stringify({
          type: "error",
          code: "INVALID_MESSAGE",
          message: "Invalid signaling message",
        }),
      );
      if (connection.parseErrors >= 3)
        connection.close(1008, "Too many invalid messages");
      return reply.code(400).send({ error: "Invalid signaling message" });
    }

    try {
      await connection.run(() => rooms.handle(connection, message));
      return reply.header("Cache-Control", "no-store").code(204).send();
    } catch (error) {
      if (error instanceof SignalingBacklogError) {
        connection.close(1013, "Signaling backlog exceeded");
        return reply.code(503).send({ error: "Signaling backlog exceeded" });
      }
      request.log.error(
        { err: error, event: "http_signaling_handler_failed" },
        "HTTPS signaling message processing failed",
      );
      connection.close(1011, "Signaling processing failed");
      return reply.code(500).send({ error: "Signaling processing failed" });
    }
  },
);

app.get("/api/signaling/poll", async (request, reply) => {
  const origin = request.headers.origin;
  if (origin && !allowedOrigin(origin))
    return reply.code(403).send({ error: "Origin not allowed" });
  const sessionId = signalingSessionId(request.headers["x-signal-session"]);
  const connection = sessionId
    ? httpSignalingConnections.get(sessionId)
    : undefined;
  if (!connection)
    return reply.code(404).send({ error: "Signaling session not found" });

  const controller = new AbortController();
  reply.raw.once("close", () => controller.abort());
  try {
    const result = await connection.poll(
      HTTP_POLL_TIMEOUT_MS,
      controller.signal,
    );
    return reply.header("Cache-Control", "no-store").send(result);
  } catch (error) {
    if (error instanceof ConcurrentPollError)
      return reply
        .code(409)
        .send({ error: "A signaling poll is already active" });
    throw error;
  }
});

app.post("/api/signaling/close", async (request, reply) => {
  if (!allowedOrigin(request.headers.origin))
    return reply.code(403).send({ error: "Origin not allowed" });
  const sessionId = signalingSessionId(request.headers["x-signal-session"]);
  const connection = sessionId
    ? httpSignalingConnections.get(sessionId)
    : undefined;
  if (!connection) return reply.code(204).send();
  const body = request.body as { leave?: unknown } | undefined;
  if (body?.leave === true)
    await connection.run(() => rooms.handle(connection, { type: "leave" }));
  connection.close(1000, "Signaling session closed");
  return reply.code(204).send();
});

const httpSignalingCleanup = setInterval(() => {
  const cutoff = Date.now() - HTTP_SESSION_IDLE_MS;
  for (const connection of httpSignalingConnections.values())
    if (connection.lastSeenAt < cutoff)
      connection.close(1001, "Signaling session expired");
}, 10_000);
httpSignalingCleanup.unref();

app.get("/ws", { websocket: true }, (socket, request) => {
  const origin = request.headers.origin;
  if (!origin || !config.allowedOrigins.has(origin)) {
    request.log.warn(
      { event: "ws_origin_rejected" },
      "Rejected signaling connection",
    );
    socket.close(1008, "Origin not allowed");
    return;
  }
  const unavailable = capacityError(request.ip);
  if (unavailable) {
    request.log.warn(
      { event: "ws_capacity_rejected" },
      "Rejected signaling connection",
    );
    socket.close(1013, unavailable);
    return;
  }

  trackConnectionOpened(request.ip);
  rooms.register(socket, request.ip);
  let parseErrors = 0;
  let windowStartedAt = Date.now();
  let messagesInWindow = 0;
  let queuedMessages = 0;
  let processing = Promise.resolve();
  socket.on("message", (raw) => {
    const now = Date.now();
    if (now - windowStartedAt >= 60_000) {
      windowStartedAt = now;
      messagesInWindow = 0;
    }
    messagesInWindow += 1;
    if (messagesInWindow > config.WS_MESSAGES_PER_MINUTE) {
      request.log.warn(
        { event: "ws_rate_limited" },
        "Closed signaling connection",
      );
      socket.close(1008, "Message rate limit exceeded");
      return;
    }
    if (queuedMessages >= 8) {
      request.log.warn(
        { event: "ws_backlog_limited" },
        "Closed signaling connection",
      );
      socket.close(1013, "Signaling backlog exceeded");
      return;
    }
    queuedMessages += 1;
    const payload = raw.toString();
    processing = processing
      .then(async () => {
        try {
          let message: ReturnType<typeof parseClientMessage>;
          try {
            message = parseClientMessage(payload);
          } catch {
            parseErrors += 1;
            if (socket.readyState === socket.OPEN)
              socket.send(
                JSON.stringify({
                  type: "error",
                  code: "INVALID_MESSAGE",
                  message: "Invalid signaling message",
                }),
              );
            if (parseErrors >= 3) {
              request.log.warn(
                { event: "ws_invalid_messages" },
                "Closed signaling connection",
              );
              socket.close(1008, "Too many invalid messages");
            }
            return;
          }
          parseErrors = 0;
          await rooms.handle(socket, message);
        } finally {
          queuedMessages -= 1;
        }
      })
      .catch((error: unknown) => {
        request.log.error(
          { err: error, event: "signaling_handler_failed" },
          "Signaling message processing failed",
        );
        socket.close(1011, "Signaling processing failed");
      });
  });
  socket.once("close", () => {
    trackConnectionClosed(request.ip);
    void rooms.disconnect(socket);
  });
  socket.on("error", (error) => request.log.warn({ error }, "WebSocket error"));
});

const staticDir = config.STATIC_DIR
  ? resolve(config.STATIC_DIR)
  : resolve(process.cwd(), "../web/dist");
if (existsSync(staticDir)) {
  await app.register(fastifyStatic, {
    root: staticDir,
    wildcard: false,
    setHeaders(response, filePath) {
      response.header(
        "Cache-Control",
        /[\\/]assets[\\/]/u.test(filePath)
          ? "public, max-age=31536000, immutable"
          : "no-cache",
      );
    },
  });
  app.setNotFoundHandler((request, reply) => {
    if (
      request.method === "GET" &&
      !request.url.startsWith("/api/") &&
      request.headers.accept?.includes("text/html")
    ) {
      return reply.sendFile("index.html");
    }
    return reply.code(404).send({ error: "Not found" });
  });
}

const shutdown = async (signal: string) => {
  app.log.info({ signal }, "Shutting down");
  clearInterval(httpSignalingCleanup);
  for (const connection of httpSignalingConnections.values())
    connection.close(1001, "Server shutting down");
  await app.close();
  await rooms.close();
  await store.close();
  process.exit(0);
};
process.once("SIGTERM", () => void shutdown("SIGTERM"));
process.once("SIGINT", () => void shutdown("SIGINT"));

await app.listen({ host: config.HOST, port: config.PORT });
