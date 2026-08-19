import react from "@astrojs/react";
import sitemap from "@astrojs/sitemap";
import { defineConfig } from "astro/config";
import { env } from "node:process";

export default defineConfig({
  site: env.PUBLIC_URL || "https://allfilego.com",
  output: "static",
  devToolbar: { enabled: false },
  integrations: [
    react(),
    sitemap({
      filter: (page) => !page.endsWith("/404/") && !page.includes("/receive/"),
      serialize(item) {
        const url = new globalThis.URL(item.url);
        if (url.pathname !== "/") {
          url.pathname = url.pathname.replace(/\/$/u, "");
          item.url = url.toString();
        }
        return item;
      },
    }),
  ],
  build: {
    assets: "assets",
  },
  server: {
    host: true,
    port: 5173,
  },
  vite: {
    build: {
      target: ["chrome107", "edge107", "firefox104", "safari16"],
      sourcemap: false,
    },
    server: {
      proxy: {
        "/api": "http://localhost:3000",
        "/ws": { target: "ws://localhost:3000", ws: true },
      },
    },
  },
});
