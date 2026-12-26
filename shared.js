// helpers shared by the page, the server and the tests
// keeps validation in one place so client and server can't drift apart

export const MESSAGE_MAX = 200;
export const NAME_MAX = 30;
export const TITLE_MAX = 140;
export const ARTIST_MAX = 80;
export const QUERY_MIN = 2;
export const QUERY_MAX = 80;
export const ALLOWED_STYLES = ["gold", "crimson", "ice", "mint", "violet"];

const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;

export function isVideoId(id) {
    return typeof id === "string" && VIDEO_ID.test(id);
}

function isHttpUrl(url) {
    if (typeof url !== "string" || url.length > 400) return false;
    try {
        const u = new URL(url);
        return u.protocol === "https:" || u.protocol === "http:";
    } catch {
        return false;
    }
}

// trims, collapses whitespace, checks length
export function checkQuery(raw) {
    const q = typeof raw === "string" ? raw.trim().replace(/\s+/g, " ") : "";
    if (q.length === 0) return { ok: false, query: "", message: "Type something to search for." };
    if (q.length < QUERY_MIN) return { ok: false, query: q, message: `Needs at least ${QUERY_MIN} characters.` };
    if (q.length > QUERY_MAX) return { ok: false, query: q, message: `Keep it under ${QUERY_MAX} characters.` };
    return { ok: true, query: q, message: "" };
}

function clamp(n, min, max, fallback) {
    if (n === null || n === undefined || n === "" || typeof n === "boolean") return fallback;
    n = Number(n);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, n));
}

// keeps ornaments from landing off the edges of the tree
export function clampPos(x, y) {
    return {
        x: Math.round(clamp(x, 8, 92, 50) * 10) / 10,
        y: Math.round(clamp(y, 6, 92, 40) * 10) / 10,
    };
}

// ---- placement ----
// gifts are about 9% wide, so anything closer than that would be overlapping
const SPOT = 9;

export function spotTaken(gifts, x, y) {
    for (const g of gifts) {
        if (Math.abs(g.x - x) < SPOT && Math.abs(g.y - y) < SPOT) return true;
    }
    return false;
}

// spiral out from where we'd like to be until a free spot turns up (or give up)
export function freeNear(gifts, x, y) {
    if (!spotTaken(gifts, x, y)) return { x, y };
    for (let r = 4; r <= 60; r += 4) {
        for (let a = 0; a < 360; a += 30) {
            const p = clampPos(x + r * Math.cos((a * Math.PI) / 180), y + r * Math.sin((a * Math.PI) / 180));
            if (!spotTaken(gifts, p.x, p.y)) return p;
        }
    }
    return null; // tree is completely full
}

export function checkStyle(style) {
    return ALLOWED_STYLES.includes(style) ? style : ALLOWED_STYLES[0];
}

// pulls the best thumbnail url out of a snippet, or "" if there isn't a safe one
function pickThumb(thumbs) {
    if (!thumbs || typeof thumbs !== "object") return "";
    for (const k of ["medium", "high", "default", "standard", "maxres"]) {
        if (thumbs[k] && isHttpUrl(thumbs[k].url)) return thumbs[k].url;
    }
    return "";
}

// one search result, or null if youtube sent us junk
export function mapVideo(item) {
    if (!item || typeof item !== "object") return null;
    const id = item.id && typeof item.id.videoId === "string" ? item.id.videoId.trim() : "";
    if (!isVideoId(id)) return null;

    const s = item.snippet && typeof item.snippet === "object" ? item.snippet : {};
    const title = typeof s.title === "string" && s.title.trim() ? s.title.trim().slice(0, TITLE_MAX) : "Untitled video";
    const artist = typeof s.channelTitle === "string" && s.channelTitle.trim() ? s.channelTitle.trim().slice(0, ARTIST_MAX) : "Unknown channel";

    return { videoId: id, title, artist, thumbnail: pickThumb(s.thumbnails) };
}

// whole response -> our own { items: [...] }, never throws
export function mapResponse(data) {
    const raw = data && Array.isArray(data.items) ? data.items : [];
    const seen = new Set();
    const out = [];
    for (const item of raw) {
        const v = mapVideo(item);
        if (!v || seen.has(v.videoId)) continue;
        seen.add(v.videoId);
        out.push(v);
    }
    return { items: out };
}

export function watchUrl(videoId) {
    return isVideoId(videoId) ? `https://www.youtube.com/watch?v=${videoId}` : "https://www.youtube.com/";
}

// the official YouTube embed, so a video can play right here on the page —
// it's YouTube's own player, nothing is downloaded or stored by us.
// autoplay only happens when the caller explicitly asks for it (the Play
// button); the page never starts audio on its own.
export function embedUrl(videoId, autoplay) {
    if (!isVideoId(videoId)) return "";
    return "https://www.youtube-nocookie.com/embed/" + videoId + "?rel=0" + (autoplay ? "&autoplay=1" : "");
}

// the server already sends { items: [{ videoId, title, artist, thumbnail }] } —
// this checks that shape before the page trusts it (mapResponse above is for
// raw YouTube responses, running it on ours would drop everything)
export function checkItems(data) {
    const raw = data && Array.isArray(data.items) ? data.items : [];
    const out = [];
    const seen = new Set();

    for (const it of raw) {
        if (!it || typeof it !== "object") continue;
        const id = typeof it.videoId === "string" ? it.videoId.trim() : "";
        if (!isVideoId(id) || seen.has(id)) continue;
        seen.add(id);
        out.push({
            videoId: id,
            title: typeof it.title === "string" && it.title.trim() ? it.title.trim().slice(0, TITLE_MAX) : "Untitled video",
            artist: typeof it.artist === "string" && it.artist.trim() ? it.artist.trim().slice(0, ARTIST_MAX) : "Unknown channel",
            thumbnail: typeof it.thumbnail === "string" && isHttpUrl(it.thumbnail) ? it.thumbnail : "",
        });
    }

    return { items: out };
}

// checks a gift record and returns a cleaned copy ready to save
export function checkGift(raw) {
    if (!raw || typeof raw !== "object") return { ok: false, message: "Gift data is missing." };

    const videoId = typeof raw.videoId === "string" ? raw.videoId.trim() : "";
    if (!isVideoId(videoId)) return { ok: false, message: "That video can't go on the tree (bad video id)." };

    const title = typeof raw.title === "string" ? raw.title.trim().slice(0, TITLE_MAX) : "";
    if (!title) return { ok: false, message: "The track needs a title." };

    const created = raw.createdAt;
    const createdAt =
        created !== null && created !== undefined && created !== "" && Number.isFinite(Number(created))
            ? Number(created)
            : Date.now();

    return {
        ok: true,
        value: {
            videoId,
            title,
            artist: typeof raw.artist === "string" ? raw.artist.trim().slice(0, ARTIST_MAX) : "",
            thumbnail: typeof raw.thumbnail === "string" && isHttpUrl(raw.thumbnail) ? raw.thumbnail : "",
            message: typeof raw.message === "string" ? raw.message.trim().slice(0, MESSAGE_MAX) : "",
            name: typeof raw.name === "string" ? raw.name.trim().slice(0, NAME_MAX) : "",
            style: checkStyle(raw.style),
            ...clampPos(raw.x, raw.y),
            createdAt,
        },
    };
}
