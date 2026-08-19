import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const SCRIPT = /<script([^>]*)>([\s\S]*?)<\/script>/giu;
const STYLE = /<style[^>]*>([\s\S]*?)<\/style>/giu;

function cspHash(body: string): string {
  const digest = createHash("sha256").update(body).digest("base64");
  return `'sha256-${digest}'`;
}

export function scriptHashesFromHtml(html: string): string[] {
  const hashes: string[] = [];
  for (const match of html.matchAll(SCRIPT)) {
    const attributes = match[1] ?? "";
    if (/\bsrc\s*=/iu.test(attributes)) continue;
    const type = attributes.match(/\btype\s*=\s*["']([^"']+)["']/iu)?.[1];
    if (
      type &&
      !["module", "text/javascript", "application/javascript"].includes(
        type.toLowerCase(),
      )
    )
      continue;
    hashes.push(cspHash(match[2] ?? ""));
  }
  return hashes;
}

export function styleHashesFromHtml(html: string): string[] {
  return [...html.matchAll(STYLE)].map((match) => cspHash(match[1] ?? ""));
}

export function staticCspHashes(root: string): {
  scripts: string[];
  styles: string[];
} {
  const scripts = new Set<string>();
  const styles = new Set<string>();
  const visit = (directory: string) => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const path = join(directory, entry.name);
      if (entry.isDirectory()) visit(path);
      else if (entry.isFile() && entry.name.endsWith(".html")) {
        const html = readFileSync(path, "utf8");
        for (const hash of scriptHashesFromHtml(html)) scripts.add(hash);
        for (const hash of styleHashesFromHtml(html)) styles.add(hash);
      }
    }
  };
  visit(root);
  return { scripts: [...scripts], styles: [...styles] };
}
