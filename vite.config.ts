import { defineConfig } from "vite";
import basicSsl from "@vitejs/plugin-basic-ssl";
import { viteSingleFile } from "vite-plugin-singlefile";
import { VitePWA } from "vite-plugin-pwa";
import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { MAX_FILE_LABEL } from "./shared/protocol";
import { MAX_SNIPPET_LABEL } from "./shared/snippet";
import {
  DEFAULT_FRAME_BYTES,
  DEFAULT_TX_FPS,
  FRAME_BYTES_OPTIONS,
  TX_FPS_OPTIONS,
} from "./shared/send-settings";
import { htmlTokens } from "./build/html-tokens";
import { inlineZxingWasm } from "./build/inline-zxing-wasm";
import { useInlineVariants } from "./build/use-inline-variants";
import { rewriteStandaloneLinks } from "./build/rewrite-standalone-links";
import { standaloneCsp } from "./build/standalone-csp";
import { emitAs } from "./build/emit-as";
import { rootPwaHead } from "./build/root-pwa-head";
import { licenseBanner } from "./build/license-banner";

/**
 * Public production URL.
 *
 * Override during deployment with:
 * VITE_SITE_URL=https://yourdomain.com/
 */
const SITE_URL =
  process.env.VITE_SITE_URL ?? "https://digit-send.vercel.app/";

const pkg = JSON.parse(
  readFileSync(resolve(__dirname, "package.json"), "utf8"),
) as {
  version: string;
};

/**
 * Returns the short Git commit hash.
 * Adds "-dirty" when uncommitted changes exist.
 */
function buildId(): string {
  const git = (command: string) =>
    execSync(command, {
      stdio: ["ignore", "pipe", "ignore"],
    })
      .toString()
      .trim();

  try {
    const hash = git("git rev-parse --short HEAD");
    const hasUncommittedChanges =
      git("git status --porcelain").length > 0;

    return hasUncommittedChanges ? `${hash}-dirty` : hash;
  } catch {
    return "unknown";
  }
}

/**
 * Builds HTML option elements from the canonical settings arrays.
 */
const selectOptions = (
  values: readonly number[],
  selected: number,
): string =>
  values
    .map((value) =>
      value === selected
        ? `<option selected>${value}</option>`
        : `<option>${value}</option>`,
    )
    .join("");

const TOKENS = {
  MAX_FILE_LABEL,
  MAX_SNIPPET_LABEL,
  SITE_URL,
  OG_IMAGE: new URL("og.png", SITE_URL).href,
  TX_FPS_OPTIONS: selectOptions(
    TX_FPS_OPTIONS,
    DEFAULT_TX_FPS,
  ),
  FRAME_BYTES_OPTIONS: selectOptions(
    FRAME_BYTES_OPTIONS,
    DEFAULT_FRAME_BYTES,
  ),
  APP_VERSION: pkg.version,
  BUILD_ID: buildId(),
};

export default defineConfig(({ mode }) => {
  const standalone =
    mode === "standalone-send" ||
    mode === "standalone-receive";

  const page =
    mode === "standalone-send" ? "send" : "receive";

  const outputFile =
    page === "send"
      ? "decimen-sender.html"
      : "decimen-receiver.html";

  const outDir = "dist-standalone";

  if (standalone) {
    return {
      base: "./",

      /*
       * Standalone files cannot load assets from public/ because all
       * required assets must be embedded into the generated HTML file.
       */
      publicDir: false,

      plugins: [
        htmlTokens(TOKENS),
        useInlineVariants(__dirname),
        inlineZxingWasm(),
        rewriteStandaloneLinks(page),
        standaloneCsp(page),
        viteSingleFile(),
        licenseBanner(pkg.version),

        /*
         * With a single Rollup HTML input, Vite generates:
         *
         * dist-standalone/index.html
         *
         * Rename it to:
         *
         * dist-standalone/decimen-sender.html
         * or
         * dist-standalone/decimen-receiver.html
         */
        emitAs(outDir, "index.html", outputFile),
      ],

      worker: {
        format: "iife",
        plugins: () => [
          useInlineVariants(__dirname),
          inlineZxingWasm(),
        ],
      },

      build: {
        outDir,

        /*
         * Keep the sender file when the receiver build runs immediately
         * afterward.
         */
        emptyOutDir: false,

        assetsInlineLimit: Number.MAX_SAFE_INTEGER,

        rollupOptions: {
          input: resolve(__dirname, `${page}/index.html`),
        },
      },
    };
  }

  return {
    base: "./",

    plugins: [
      htmlTokens(TOKENS),
      basicSsl(),

      VitePWA({
        registerType: "autoUpdate",
        injectRegister: false,

        manifest: {
          name: "Decimen Optical Transfer",
          short_name: "Decimen",
          description:
            "Send a file or text between two devices with a screen and a camera. No network.",
          theme_color: "#070a11",
          background_color: "#070a11",
          display: "standalone",
          start_url: "./",

          icons: [
            {
              src: "icon-192.png",
              sizes: "192x192",
              type: "image/png",
              purpose: "any",
            },
            {
              src: "icon-512.png",
              sizes: "512x512",
              type: "image/png",
              purpose: "any",
            },
            {
              src: "icon-maskable-512.png",
              sizes: "512x512",
              type: "image/png",
              purpose: "maskable",
            },
          ],
        },

        workbox: {
          clientsClaim: true,
          maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
          globPatterns: [
            "**/*.{js,css,html,wasm,png,svg}",
          ],

          runtimeCaching: [
            {
              urlPattern: /\/received-media\//,
              handler: "CacheOnly" as const,

              options: {
                cacheName: "received-media",
                rangeRequests: true,
                matchOptions: {
                  ignoreSearch: true,
                },
              },
            },
          ],
        },
      }),

      rootPwaHead(),
      licenseBanner(pkg.version),
    ],

    build: {
      rollupOptions: {
        input: {
          index: resolve(__dirname, "index.html"),
          send: resolve(__dirname, "send/index.html"),
          receive: resolve(
            __dirname,
            "receive/index.html",
          ),
        },
      },
    },

    /*
     * Allows other devices on your local network to open the app.
     */
    server: {
      host: true,
    },

    preview: {
      host: true,
    },
  };
});