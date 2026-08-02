/* global self, URL, Response, ReadableStream, ByteLengthQueuingStrategy */

const DOWNLOAD_PREFIX = "/__transfer_download__/";
const downloads = new Map();

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) =>
  event.waitUntil(self.clients.claim()),
);

self.addEventListener("message", (event) => {
  const message = event.data;
  const port = event.ports[0];
  if (!port || message?.type !== "prepare-download") return;

  let finishLifetime;
  const lifetime = new Promise((resolve) => {
    finishLifetime = resolve;
  });
  const state = {
    id: message.id,
    name: message.name,
    size: message.size,
    mime: message.mime || "application/octet-stream",
    port,
    controller: undefined,
    queue: [],
    ending: false,
    finished: false,
    finishLifetime,
  };
  event.waitUntil(lifetime);
  downloads.set(state.id, state);
  port.onmessage = (portEvent) => handlePortMessage(state, portEvent.data);
  port.start();
  port.postMessage({ type: "prepared" });
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (!url.pathname.startsWith(DOWNLOAD_PREFIX)) return;

  const id = decodeURIComponent(url.pathname.slice(DOWNLOAD_PREFIX.length));
  const state = downloads.get(id);
  if (!state) {
    event.respondWith(new Response("Download expired", { status: 404 }));
    return;
  }

  const stream = new ReadableStream(
    {
      start(controller) {
        state.controller = controller;
        state.port.postMessage({ type: "ready" });
        drain(state);
      },
      pull() {
        drain(state);
      },
      cancel(reason) {
        if (state.finished) return;
        state.finished = true;
        downloads.delete(state.id);
        state.finishLifetime();
        state.port.postMessage({
          type: "cancelled",
          reason: typeof reason === "string" ? reason : "Download cancelled",
        });
        state.port.close();
      },
    },
    new ByteLengthQueuingStrategy({ highWaterMark: 4 * 1024 * 1024 }),
  );

  event.respondWith(
    new Response(stream, {
      headers: {
        "Cache-Control": "no-store",
        "Content-Disposition": contentDisposition(state.name),
        "Content-Length": String(state.size),
        "Content-Type": state.mime,
        "X-Content-Type-Options": "nosniff",
      },
    }),
  );
});

function handlePortMessage(state, message) {
  if (state.finished) return;
  if (message?.type === "chunk") {
    state.queue.push(message);
    drain(state);
    return;
  }
  if (message?.type === "end") {
    state.ending = true;
    drain(state);
    return;
  }
  if (message?.type === "abort") {
    state.finished = true;
    downloads.delete(state.id);
    state.finishLifetime();
    state.queue.length = 0;
    try {
      state.controller?.error(new Error(message.reason || "Transfer aborted"));
    } catch {
      // The browser may already have cancelled the response stream.
    }
    state.port.postMessage({ type: "aborted" });
    state.port.close();
  }
}

function drain(state) {
  const controller = state.controller;
  if (!controller || state.finished) return;

  while (state.queue.length > 0 && (controller.desiredSize ?? 1) > 0) {
    const message = state.queue.shift();
    try {
      controller.enqueue(
        new Uint8Array(message.buffer, message.offset, message.length),
      );
      state.port.postMessage({ type: "ack", sequence: message.sequence });
    } catch (error) {
      state.finished = true;
      downloads.delete(state.id);
      state.finishLifetime();
      state.port.postMessage({
        type: "cancelled",
        reason: error instanceof Error ? error.message : "Download failed",
      });
      state.port.close();
      return;
    }
  }

  if (state.ending && state.queue.length === 0 && !state.finished) {
    state.finished = true;
    downloads.delete(state.id);
    state.finishLifetime();
    controller.close();
    state.port.postMessage({ type: "closed" });
    state.port.close();
  }
}

function contentDisposition(name) {
  const fallback = name
    .normalize("NFKD")
    .replace(/[^\x20-\x7e]/g, "_")
    .replace(/["\\]/g, "_");
  return `attachment; filename="${fallback}"; filename*=UTF-8''${encodeURIComponent(name)}`;
}
