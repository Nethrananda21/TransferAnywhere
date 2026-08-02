import { existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import fastifyStatic from '@fastify/static';
import websocket from '@fastify/websocket';
import Fastify from 'fastify';
import { MAX_SIGNAL_BYTES, parseClientMessage } from '@transfer/protocol';
import { config } from './config.js';
import { RoomRegistry } from './rooms.js';
import { createRoomStore } from './store.js';
import { createIceServers } from './turn.js';

const app = Fastify({
  logger: { level: config.LOG_LEVEL },
  bodyLimit: 16 * 1024,
  trustProxy: true,
  requestTimeout: 10_000,
});

const store = await createRoomStore(config.REDIS_URL, config.NODE_ENV === 'production');
const rooms = new RoomRegistry(store);

await app.register(helmet, {
  global: true,
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      connectSrc: ["'self'", 'ws:', 'wss:'],
      imgSrc: ["'self'", 'data:', 'blob:'],
      styleSrc: ["'self'", "'unsafe-inline'"],
      workerSrc: ["'self'", 'blob:'],
      objectSrc: ["'none'"],
      frameAncestors: ["'none'"],
      scriptSrc: ["'self'", "'wasm-unsafe-eval'"],
      upgradeInsecureRequests: config.NODE_ENV === 'production' ? [] : null,
    },
  },
  crossOriginEmbedderPolicy: false,
});

await app.register(cors, {
  origin(origin, callback) {
    if (!origin || config.allowedOrigins.has(origin)) callback(null, true);
    else callback(null, false);
  },
  methods: ['GET'],
});

await app.register(websocket, {
  options: { maxPayload: MAX_SIGNAL_BYTES, perMessageDeflate: false },
});

app.get('/api/health', async (_request, reply) => {
  try {
    await store.ping();
    return { status: 'ok', roomStore: 'ok', uptimeSeconds: Math.floor(process.uptime()) };
  } catch {
    return reply.code(503).send({ status: 'degraded', roomStore: 'unavailable' });
  }
});

app.get('/api/ice', async (request, reply) => {
  const ipHash = createHash('sha256').update(request.ip).digest('hex').slice(0, 24);
  if (!(await store.allowAttempt(`ice-${ipHash}`, 60, 60))) {
    return reply.code(429).send({ error: 'Too many ICE credential requests' });
  }
  reply.header('Cache-Control', 'no-store');
  return {
    ...createIceServers(),
    reconnectGraceSeconds: config.PEER_RECONNECT_GRACE_SECONDS,
  };
});

app.get('/ws', { websocket: true }, (socket, request) => {
  const origin = request.headers.origin;
  if (origin && !config.allowedOrigins.has(origin)) {
    socket.close(1008, 'Origin not allowed');
    return;
  }

  rooms.register(socket, request.ip);
  let parseErrors = 0;
  socket.on('message', (raw) => {
    void (async () => {
      try {
        const message = parseClientMessage(raw.toString());
        parseErrors = 0;
        await rooms.handle(socket, message);
      } catch {
        parseErrors += 1;
        socket.send(JSON.stringify({ type: 'error', code: 'INVALID_MESSAGE', message: 'Invalid signaling message' }));
        if (parseErrors >= 3) socket.close(1008, 'Too many invalid messages');
      }
    })();
  });
  socket.on('close', () => rooms.disconnect(socket));
  socket.on('error', (error) => request.log.warn({ error }, 'WebSocket error'));
});

const staticDir = config.STATIC_DIR ? resolve(config.STATIC_DIR) : resolve(process.cwd(), '../web/dist');
if (existsSync(staticDir)) {
  await app.register(fastifyStatic, { root: staticDir, wildcard: false });
  app.setNotFoundHandler((request, reply) => {
    if (request.method === 'GET' && !request.url.startsWith('/api/') && request.headers.accept?.includes('text/html')) {
      return reply.sendFile('index.html');
    }
    return reply.code(404).send({ error: 'Not found' });
  });
}

const shutdown = async (signal: string) => {
  app.log.info({ signal }, 'Shutting down');
  await app.close();
  await store.close();
  process.exit(0);
};
process.once('SIGTERM', () => void shutdown('SIGTERM'));
process.once('SIGINT', () => void shutdown('SIGINT'));

await app.listen({ host: config.HOST, port: config.PORT });
