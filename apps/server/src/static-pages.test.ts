import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Fastify from "fastify";
import { describe, expect, it } from "vitest";
import {
  indexableDocument,
  isReceivePage,
  registerStaticPages,
} from "./static-pages.js";

describe("static page routing", () => {
  it("maps published pages with optional trailing slashes and queries", () => {
    expect(indexableDocument("/security")).toBe("security/index.html");
    expect(indexableDocument("/file-transfer-comparison")).toBe(
      "file-transfer-comparison/index.html",
    );
    expect(indexableDocument("/send-large-files/?source=test")).toBe(
      "send-large-files/index.html",
    );
  });

  it("does not turn unknown or nested paths into an app-shell success", () => {
    expect(indexableDocument("/not-a-page")).toBeUndefined();
    expect(indexableDocument("/security/private")).toBeUndefined();
    expect(indexableDocument("/.env")).toBeUndefined();
  });

  it("accepts only six-digit ephemeral receive paths", () => {
    expect(isReceivePage("/receive/123456")).toBe(true);
    expect(isReceivePage("/receive/123456/?source=qr")).toBe(true);
    expect(isReceivePage("/receive/12345")).toBe(false);
    expect(isReceivePage("/receive/123456/extra")).toBe(false);
  });

  it("serves published pages for browser, crawler, and generic fetch requests", async () => {
    const staticDir = mkdtempSync(join(tmpdir(), "allfilego-static-"));
    mkdirSync(join(staticDir, "security"));
    writeFileSync(join(staticDir, "index.html"), "transfer shell");
    writeFileSync(join(staticDir, "404.html"), "not found");
    writeFileSync(join(staticDir, "security", "index.html"), "security");

    const app = Fastify({ logger: false });
    try {
      await registerStaticPages(app, staticDir);

      for (const request of [
        { method: "GET" as const, url: "/security" },
        {
          method: "GET" as const,
          url: "/security/",
          headers: { accept: "*/*" },
        },
        {
          method: "GET" as const,
          url: "/security?source=audit",
          headers: { accept: "application/json" },
        },
        { method: "HEAD" as const, url: "/security/" },
      ]) {
        const response = await app.inject(request);
        expect(response.statusCode).toBe(200);
        expect(response.headers["content-type"]).toContain("text/html");
        if (request.method === "GET") expect(response.body).toBe("security");
      }

      const unknownGenericRequest = await app.inject({
        method: "GET",
        url: "/not-a-page",
        headers: { accept: "*/*" },
      });
      expect(unknownGenericRequest.statusCode).toBe(404);
      expect(unknownGenericRequest.json()).toEqual({ error: "Not found" });
    } finally {
      await app.close();
      rmSync(staticDir, { recursive: true, force: true });
    }
  });

  it("serves receive pages as private successes and real misses as 404s", async () => {
    const staticDir = mkdtempSync(join(tmpdir(), "allfilego-static-"));
    writeFileSync(join(staticDir, "index.html"), "transfer shell");
    writeFileSync(join(staticDir, "404.html"), "not found");

    const app = Fastify({ logger: false });
    try {
      await registerStaticPages(app, staticDir);

      const receive = await app.inject({
        method: "GET",
        url: "/receive/123456",
        headers: { accept: "*/*" },
      });
      expect(receive.statusCode).toBe(200);
      expect(receive.body).toBe("transfer shell");
      expect(receive.headers["x-robots-tag"]).toBe("noindex");
      expect(receive.headers["cache-control"]).toBe("no-store");
      expect(receive.headers["referrer-policy"]).toBe("no-referrer");

      const receiveHead = await app.inject({
        method: "HEAD",
        url: "/receive/123456",
        headers: { accept: "text/html" },
      });
      expect(receiveHead.statusCode).toBe(200);
      expect(receiveHead.headers["x-robots-tag"]).toBe("noindex");
      expect(receiveHead.headers["cache-control"]).toBe("no-store");

      const missing = await app.inject({
        method: "GET",
        url: "/not-a-page",
        headers: { accept: "text/html" },
      });
      expect(missing.statusCode).toBe(404);
      expect(missing.body).toBe("not found");
    } finally {
      await app.close();
      rmSync(staticDir, { recursive: true, force: true });
    }
  });
});
