import { readdirSync } from "node:fs";
import babel from "@rolldown/plugin-babel";
import tailwindcss from "@tailwindcss/vite";
import { tidenSourceMaps } from "@tiden/telemetry-sourcemaps";
import react, { reactCompilerPreset } from "@vitejs/plugin-react";
import { resolve } from "path";
import { defineConfig, type ProxyOptions } from "vite";
import { serviceWorker } from "./vite/service-worker.mts";

let devProxyServer = "http://localhost:8081";
if (process.env.DEV_PROXY_SERVER && process.env.DEV_PROXY_SERVER.length > 0) {
  console.log("Use devProxyServer from environment: ", process.env.DEV_PROXY_SERVER);
  devProxyServer = process.env.DEV_PROXY_SERVER;
}

// A backend that is down answers 502 here, as it would behind any reverse proxy. Vite's own
// answer is a 500, which the app could not tell apart from a server error.
const answerBadGatewayWhenDown: ProxyOptions["configure"] = (proxy) => {
  proxy.on("error", (_error, _request, response) => {
    if ("writeHead" in response && !response.headersSent) response.writeHead(502).end();
  });
};

// Source maps go to Tiden only from builds that carry an API token and a product, such as a release
// build in CI. They are emitted hidden and deleted after the upload, so none ship in the binary.
const uploadSourceMaps = Boolean(process.env.TIDEN_API_TOKEN && process.env.TIDEN_PRODUCT_ID);
// `pnpm release` builds straight into the Go server's embedded assets; other builds use dist.
const buildDir = process.env.npm_lifecycle_event === "release" ? "../server/frontend/dist" : "dist";

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    babel({ presets: [reactCompilerPreset()] }),
    tailwindcss(),
    // Production builds only: the dev server runs without a service worker.
    serviceWorker({
      entry: "src/sw/sw.ts",
      publicDir: resolve(import.meta.dirname, "public"),
      locales: readdirSync(resolve(import.meta.dirname, "src/locales")).map((file) => file.replace(/\.json$/, "")),
    }),
    ...(uploadSourceMaps
      ? [
          tidenSourceMaps.vite({
            url: process.env.TIDEN_URL || "https://app.tiden.ai",
            productId: process.env.TIDEN_PRODUCT_ID as string,
            authToken: process.env.TIDEN_API_TOKEN as string,
            release: process.env.VITE_TIDEN_RELEASE || undefined,
            outDir: buildDir,
            filesToDeleteAfterUpload: [`${buildDir}/**/*.map`],
          }),
        ]
      : []),
  ],
  server: {
    host: "0.0.0.0",
    port: 3001,
    proxy: {
      "^/api/sse": {
        target: devProxyServer,
        xfwd: true,
        // SSE requires no response buffering and longer timeout.
        timeout: 0,
        configure: answerBadGatewayWhenDown,
      },
      "^/api": {
        target: devProxyServer,
        xfwd: true,
        configure: answerBadGatewayWhenDown,
      },
      "^/memos.api": {
        target: devProxyServer,
        xfwd: true,
        configure: answerBadGatewayWhenDown,
      },
      "^/file": {
        target: devProxyServer,
        xfwd: true,
        configure: answerBadGatewayWhenDown,
      },
      // The app asks this to learn whether the server is there.
      "^/healthz": {
        target: devProxyServer,
        xfwd: true,
        configure: answerBadGatewayWhenDown,
      },
    },
  },
  resolve: {
    alias: {
      "@/": `${resolve(import.meta.dirname, "src")}/`,
    },
  },
  build: {
    sourcemap: uploadSourceMaps ? "hidden" : false,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: "utils-vendor",
              test: /node_modules[\\/](dayjs|lodash-es)([\\/]|$)/,
            },
            {
              name: "leaflet-vendor",
              test: /node_modules[\\/]leaflet([\\/]|$)/,
            },
          ],
        },
      },
    },
  },
});
