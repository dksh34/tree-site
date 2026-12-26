// Cloudflare Worker for melody tree.
//
// Everything that isn't /api/* is served straight from the static assets
// (index.html, script.js, the gift pngs), so this file only exists to keep
// the YouTube key off the browser — the same proxy as server.js locally and
// api/search.js on Vercel.

import { checkQuery, mapResponse } from "../shared.js";

const YT = "https://www.googleapis.com/youtube/v3/search";
const TIMEOUT = 8000;
const LIMIT = 30; // searches per minute per ip (per isolate — best effort)
const WINDOW = 60_000;
const hits = new Map<string, { n: number; until: number }>();

type Env = {
    ASSETS: Fetcher;
    YOUTUBE_API_KEY: string;
};

function json(body: unknown, code: number): Response {
    return new Response(JSON.stringify(body), {
        status: code,
        headers: {
            "Content-Type": "application/json; charset=utf-8",
            "Cache-Control": "no-store",
        },
    });
}

function clientIp(request: Request): string {
    return (
        request.headers.get("cf-connecting-ip") ||
        (request.headers.get("x-forwarded-for") || "").split(",")[0].trim() ||
        "?"
    );
}

let lastSweep = 0;

function overLimit(ip: string): boolean {
    const now = Date.now();

    // sweep old buckets now and then so the map doesn't grow forever —
    // done here instead of on a timer, because Workers forbids timers at
    // module scope
    if (now - lastSweep > WINDOW) {
        lastSweep = now;
        for (const [k, b] of hits) if (now > b.until) hits.delete(k);
    }

    let b = hits.get(ip);
    if (!b || now > b.until) {
        b = { n: 0, until: now + WINDOW };
        hits.set(ip, b);
    }
    return ++b.n > LIMIT;
}

async function search(request: Request, url: URL, env: Env): Promise<Response> {
    if (overLimit(clientIp(request))) {
        return json(
            { error: { code: "rate_limited", message: "Too many searches right now — wait a minute and try again." } },
            429,
        );
    }

    const check = checkQuery(url.searchParams.get("q"));
    if (!check.ok) {
        return json({ error: { code: "invalid_query", message: check.message } }, 400);
    }

    const KEY = (env.YOUTUBE_API_KEY || "").trim();
    if (!KEY) {
        return json(
            {
                error: {
                    code: "setup_required",
                    message: "The server is missing its YouTube API key — set the YOUTUBE_API_KEY secret on the Worker (see the README).",
                },
            },
            503,
        );
    }

    const up = new URL(YT);
    up.search = new URLSearchParams({
        part: "snippet",
        type: "video",
        videoEmbeddable: "true",
        maxResults: "12",
        q: check.query,
        key: KEY,
    }).toString();

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), TIMEOUT);

    try {
        const r = await fetch(up, { signal: ctrl.signal, headers: { Accept: "application/json" } });

        if (!r.ok) {
            // don't forward whatever youtube said, and never the key
            const msg =
                r.status === 403
                    ? "YouTube rejected the request — check that the API is enabled and has quota left."
                    : "The music search provider is unavailable right now. Try again shortly.";
            return json({ error: { code: "provider_rejected", message: msg } }, 502);
        }

        return json(mapResponse(await r.json()), 200);
    } catch (e) {
        const slow = e instanceof Error && e.name === "AbortError";
        return json(
            {
                error: {
                    code: "provider_unavailable",
                    message: slow ? "YouTube took too long to answer. Try again." : "Couldn't reach YouTube right now. Try again shortly.",
                },
            },
            502,
        );
    } finally {
        clearTimeout(timer);
    }
}

export default {
    async fetch(request: Request, env: Env): Promise<Response> {
        if (request.method !== "GET" && request.method !== "HEAD") {
            return json({ error: { code: "method_not_allowed", message: "Only GET works here." } }, 405);
        }

        const url = new URL(request.url);

        if (url.pathname === "/api/search") {
            if (request.method === "HEAD") {
                return new Response(null, { headers: { "Content-Type": "application/json; charset=utf-8" } });
            }
            return search(request, url, env);
        }

        if (url.pathname.startsWith("/api/")) {
            return json({ error: { code: "not_found", message: "Unknown endpoint." } }, 404);
        }

        // anything else is a page, stylesheet, script or image — hand it to
        // the static assets (the Worker only runs first for /api/*)
        return env.ASSETS.fetch(request);
    },
} satisfies ExportedHandler<Env>;
