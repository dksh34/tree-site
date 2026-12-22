// serves the site and proxies youtube searches so the api key never
// reaches the browser. run with:
//   YOUTUBE_API_KEY=your-key node server.js

import http from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { checkQuery, mapResponse } from "./shared.js";

const root = path.dirname(fileURLToPath(import.meta.url));

// pull values out of .env if there is one (real env vars win)
try {
    const env = await readFile(path.join(root, ".env"), "utf8");
    for (const line of env.split("\n")) {
        const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
        if (m && process.env[m[1]] === undefined && m[2]) process.env[m[1]] = m[2];
    }
} catch {
    // no .env, fine — shell env or nothing
}

const PORT = Number(process.env.PORT) || 3000;
const KEY = (process.env.YOUTUBE_API_KEY || "").trim();

const YT = "https://www.googleapis.com/youtube/v3/search";
const TIMEOUT = 8000;
const LIMIT = 30; // searches per minute per ip
const WINDOW = 60_000;
const hits = new Map();

const TYPES = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".ico": "image/x-icon",
};

function json(res, code, body) {
    const s = JSON.stringify(body);
    res.writeHead(code, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
    res.end(s);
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

// clear old buckets now and then so the map doesn't grow forever
setInterval(() => {
    const now = Date.now();
    for (const [ip, b] of hits) if (now > b.until) hits.delete(ip);
}, WINDOW).unref();

async function search(req, res, url) {
    const ip = req.socket.remoteAddress || "?";

    if (overLimit(ip)) {
        return json(res, 429, { error: { code: "rate_limited", message: "Too many searches right now — wait a minute and try again." } });
    }

    const check = checkQuery(url.searchParams.get("q"));
    if (!check.ok) {
        return json(res, 400, { error: { code: "invalid_query", message: check.message } });
    }

    if (!KEY) {
        return json(res, 503, {
            error: { code: "setup_required", message: "The server is missing its YouTube API key. Set YOUTUBE_API_KEY and restart — see the README." },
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

async function serveFile(res, pathname) {
    let rel = decodeURIComponent(pathname);
    if (rel === "/" || rel === "") rel = "/index.html";

    const file = path.resolve(path.join(root, rel));
    if (file !== root && !file.startsWith(root + path.sep)) {
        res.writeHead(403);
        return res.end("Forbidden");
    }

    try {
        const data = await readFile(file);
        const ext = path.extname(file).toLowerCase();
        res.writeHead(200, { "Content-Type": TYPES[ext] || "application/octet-stream", "Cache-Control": "no-cache" });
        res.end(data);
    } catch {
        res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("Not found");
    }
}

const server = http.createServer(async (req, res) => {
    if (req.method !== "GET" && req.method !== "HEAD") {
        res.writeHead(405, { Allow: "GET, HEAD" });
        return res.end("Method not allowed");
    }

    let url;
    try {
        url = new URL(req.url, "http://" + (req.headers.host || "localhost"));
    } catch {
        res.writeHead(400);
        return res.end("Bad request");
    }

    if (url.pathname === "/api/search") {
        if (req.method === "HEAD") {
            res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
            return res.end();
        }
        return search(req, res, url);
    }

    if (url.pathname.startsWith("/api/")) {
        return json(res, 404, { error: { code: "not_found", message: "Unknown endpoint." } });
    }

    return serveFile(res, url.pathname);
});

server.listen(PORT, () => {
    console.log("melody tree → http://localhost:" + PORT);
    console.log(KEY ? "youtube key: loaded" : "WARNING: YOUTUBE_API_KEY not set, searches will fail — see README.md");
});
