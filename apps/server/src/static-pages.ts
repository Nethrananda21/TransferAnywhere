const INDEXABLE_PAGE_SLUGS = new Set([
  "about",
  "browser-compatibility",
  "browser-to-browser-file-transfer",
  "file-transfer-comparison",
  "file-transfer-without-cloud",
  "how-it-works",
  "local-file-transfer",
  "privacy",
  "security",
  "send-large-files",
  "terms",
]);

function requestPath(url: string): string {
  const queryAt = url.indexOf("?");
  return queryAt === -1 ? url : url.slice(0, queryAt);
}

export function indexableDocument(url: string): string | undefined {
  const path = requestPath(url).replace(/^\/+|\/+$/gu, "");
  return INDEXABLE_PAGE_SLUGS.has(path) ? `${path}/index.html` : undefined;
}

export function isReceivePage(url: string): boolean {
  return /^\/receive\/\d{6}\/?$/u.test(requestPath(url));
}

export async function registerStaticPages(
  app: FastifyInstance,
  staticDir: string,
): Promise<void> {
  if (!existsSync(staticDir)) return;

  app.addHook("onSend", async (request, reply, payload) => {
    if (isReceivePage(request.url)) {
      reply
        .header("X-Robots-Tag", "noindex")
        .header("Cache-Control", "no-store")
        .header("Referrer-Policy", "no-referrer");
    } else if (reply.statusCode === 404) {
      reply.header("Cache-Control", "no-store");
    }
    return payload;
  });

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
    const pageRequest =
      (request.method === "GET" || request.method === "HEAD") &&
      !request.url.startsWith("/api/");

    if (pageRequest) {
      const document = indexableDocument(request.url);
      if (document) return reply.code(200).sendFile(document);
      if (isReceivePage(request.url)) {
        return reply
          .code(200)
          .header("X-Robots-Tag", "noindex")
          .header("Cache-Control", "no-store")
          .header("Referrer-Policy", "no-referrer")
          .sendFile("index.html");
      }
      if (request.headers.accept?.includes("text/html")) {
        return reply
          .code(404)
          .header("Cache-Control", "no-store")
          .sendFile("404.html");
      }
    }
    return reply.code(404).send({ error: "Not found" });
  });
}
import { existsSync } from "node:fs";
import fastifyStatic from "@fastify/static";
import type { FastifyInstance } from "fastify";
