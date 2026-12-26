// vercel serverless function — the same youtube search proxy as server.js,
// so the api key never reaches the browser. on vercel the key comes from the
// project's environment variables (dashboard or `vercel env add`), never from
// a file in the repo. serves GET /api/search?q=...

import { checkQuery, mapResponse } from "../shared.js";

const KEY = (process.env.YOUTUBE_API_KEY || "").trim();
const YT = "https://www.googleapis.com/youtube/v3/search";
const TIMEOUT = 8000;
const LIMIT = 30; // searches per minute per ip (per warm instance — best effort on serverless)
const WINDOW = 60_000;
const hits = new Map();

function json(res, code, body) {
    res.writeHead(code, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
    res.end(JSON.stringify(body));
}

function overLimit(ip) {
    const now = Date.now();
    let b = hits.get(ip);
    if (!b || now > b.until) {
        b = { n: 0, until: now + WINDOW };
        hits.set(ip, b);
    }
    return ++b.n > LIMIT;
}

export default async function handler(req, res) {
    if (req.method && req.method !== "GET") {
        res.setHeader("Allow", "GET");
        return json(res, 405, { error: { code: "method_not_allowed", message: "Only GET works here." } });
    }

    // vercel hands us x-forwarded-for; fall back for local runs
    const fwd = (req.headers && req.headers["x-forwarded-for"]) || "";
    const ip = (Array.isArray(fwd) ? fwd[0] : fwd).split(",")[0].trim() ||
        (req.socket && req.socket.remoteAddress) ||
        "?";

    if (overLimit(ip)) {
        return json(res, 429, { error: { code: "rate_limited", message: "Too many searches right now — wait a minute and try again." } });
    }

    // vercel parses the query string for us; the url fallback keeps this
    // runnable anywhere (and in tests)
    let q = req.query && typeof req.query.q === "string" ? req.query.q : "";
    if (!q && req.url) {
        try {
            q = new URL(req.url, "http://localhost").searchParams.get("q") || "";
        } catch {
            q = "";
        }
    }

    const check = checkQuery(q);
    if (!check.ok) {
        return json(res, 400, { error: { code: "invalid_query", message: check.message } });
    }

    if (!KEY) {
        return json(res, 503, {
            error: { code: "setup_required", message: "The server is missing its YouTube API key — set YOUTUBE_API_KEY in your environment variables (see the README)." },
        });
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
            return json(res, 502, { error: { code: "provider_rejected", message: msg } });
        }

        return json(res, 200, mapResponse(await r.json()));
    } catch (e) {
        const slow = e && e.name === "AbortError";
        return json(res, 502, {
            error: { code: "provider_unavailable", message: slow ? "YouTube took too long to answer. Try again." : "Couldn't reach YouTube right now. Try again shortly." },
        });
    } finally {
        clearTimeout(timer);
    }
}
