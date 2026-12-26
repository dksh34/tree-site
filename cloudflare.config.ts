import { bindings, defineConfig } from "cf/config";

import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default {
    worker: {
        name: "melody-tree",
        entrypoint,
        compatibilityDate: "2026-12-17",
        observability: {
            enabled: true,
        },
        // only the API needs the Worker; pages, styles and images are served
        // straight from the static assets
        assets: {
            runWorkerFirst: ["/api/*"],
        },
        env: {
            // lets the Worker fall back to the static files (and serve the
            // asset 404) for any path that isn't /api/*
            ASSETS: bindings.assets(),
            // value lives in Cloudflare, never in the repo — see README
            YOUTUBE_API_KEY: bindings.secret(),
        },
    },
} satisfies CloudflareConfig;
