import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { scriptHashesFromHtml, styleHashesFromHtml } from "./static-csp.js";

describe("static CSP hashes", () => {
  it("hashes exact inline script bodies and ignores external scripts", () => {
    const body = "window.ready = true;";
    const expected = createHash("sha256").update(body).digest("base64");
    expect(
      scriptHashesFromHtml(
        `<script>${body}</script><script type="module" src="/app.js"></script>`,
      ),
    ).toEqual([`'sha256-${expected}'`]);
  });

  it("ignores inert structured data scripts", () => {
    expect(
      scriptHashesFromHtml('<script type="application/ld+json">{}</script>'),
    ).toHaveLength(0);
  });

  it("hashes inline style elements", () => {
    const body = "astro-island { display: contents }";
    const expected = createHash("sha256").update(body).digest("base64");
    expect(styleHashesFromHtml(`<style>${body}</style>`)).toEqual([
      `'sha256-${expected}'`,
    ]);
  });
});
