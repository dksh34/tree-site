import test from "node:test";
import assert from "node:assert/strict";
import {
    checkQuery,
    mapVideo,
    mapResponse,
    checkItems,
    clampPos,
    checkGift,
    checkStyle,
    spotTaken,
    freeNear,
    embedUrl,
    watchUrl,
    isVideoId,
    QUERY_MAX,
    MESSAGE_MAX,
    ALLOWED_STYLES,
} from "../shared.js";

const item = {
    id: { videoId: "dQw4w9WgXcQ" },
    snippet: {
        title: "A Song Title",
        channelTitle: "An Artist",
        thumbnails: { high: { url: "https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg" } },
    },
};

// ---- queries ----

test("empty or whitespace queries are rejected", () => {
    assert.equal(checkQuery("").ok, false);
    assert.equal(checkQuery("   \n ").ok, false);
    assert.equal(checkQuery(undefined).ok, false);
});

test("queries get trimmed and squashed", () => {
    assert.equal(checkQuery("  cold   play  ").query, "cold play");
});

test("over-long queries are rejected", () => {
    assert.equal(checkQuery("a".repeat(QUERY_MAX + 5)).ok, false);
});

// ---- mapping provider results ----

test("a normal video maps to our shape", () => {
    assert.deepEqual(mapVideo(item), {
        videoId: "dQw4w9WgXcQ",
        title: "A Song Title",
        artist: "An Artist",
        thumbnail: "https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg",
    });
});

test("junk without a video id is dropped", () => {
    assert.equal(mapVideo({ snippet: { title: "x" } }), null);
    assert.equal(mapVideo({ id: { videoId: "too-short" } }), null);
    assert.equal(mapVideo(null), null);
    assert.equal(mapVideo("nope"), null);
});

test("missing metadata falls back, unsafe thumbnails are dropped", () => {
    const v = mapVideo({ id: { videoId: "dQw4w9WgXcQ" }, snippet: { thumbnails: { high: { url: "javascript:alert(1)" } } } });
    assert.equal(v.title, "Untitled video");
    assert.equal(v.artist, "Unknown channel");
    assert.equal(v.thumbnail, "");
});

test("malformed responses come back as an empty list, not a crash", () => {
    assert.deepEqual(mapResponse(null), { items: [] });
    assert.deepEqual(mapResponse({}), { items: [] });
    assert.deepEqual(mapResponse({ items: "oops" }), { items: [] });
    assert.deepEqual(mapResponse({ items: [null, 7, {}] }), { items: [] });
});

test("duplicate ids only show once", () => {
    assert.equal(mapResponse({ items: [item, item] }).items.length, 1);
});

// ---- the server's own response, as the page receives it ----

const fromServer = {
    items: [
        { videoId: "dQw4w9WgXcQ", title: "A Song Title", artist: "An Artist", thumbnail: "https://i.ytimg.com/vi/dQw4w9WgXcQ/mqdefault.jpg" },
        { videoId: "dQw4w9WgXcQ", title: "dupe", artist: "x", thumbnail: "" }, // dropped
        { videoId: "!!!bad", title: "junk", artist: "x", thumbnail: "" }, // dropped
        "nonsense",
        null,
    ],
};

test("server-shaped items survive the page's check (the double-map bug)", () => {
    const items = checkItems(fromServer).items;
    assert.equal(items.length, 1);
    assert.equal(items[0].videoId, "dQw4w9WgXcQ");
    assert.equal(items[0].title, "A Song Title");
});

test("checkItems tolerates junk and missing fields", () => {
    assert.deepEqual(checkItems(null), { items: [] });
    assert.deepEqual(checkItems({}), { items: [] });
    assert.deepEqual(checkItems({ items: "no" }), { items: [] });
    const items = checkItems({ items: [{ videoId: "dQw4w9WgXcQ" }] }).items;
    assert.equal(items[0].title, "Untitled video");
    assert.equal(items[0].artist, "Unknown channel");
    assert.equal(items[0].thumbnail, "");
});

// ---- placement ----

test("spots close together count as taken", () => {
    const gifts = [{ x: 50, y: 40 }];
    assert.equal(spotTaken(gifts, 50, 40), true);   // same spot
    assert.equal(spotTaken(gifts, 54, 40), true);   // 4% to the right — would overlap
    assert.equal(spotTaken(gifts, 50, 47), true);   // 7% below — would overlap
    assert.equal(spotTaken(gifts, 65, 40), false);  // far enough away
    assert.equal(spotTaken([], 50, 40), false);     // empty tree
});

test("freeNear steps around an occupied spot", () => {
    const gifts = [{ x: 50, y: 40 }];
    const moved = freeNear(gifts, 50, 40);
    assert.notDeepEqual(moved, { x: 50, y: 40 });
    assert.equal(spotTaken(gifts, moved.x, moved.y), false);
    // an already-free spot comes back untouched
    assert.deepEqual(freeNear(gifts, 20, 80), { x: 20, y: 80 });
});

// ---- embeds ----

test("embedUrl builds the official YouTube embed", () => {
    const url = embedUrl("dQw4w9WgXcQ", false);
    assert.ok(url.startsWith("https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ"));
    assert.ok(!url.includes("autoplay")); // nothing starts on its own
    assert.ok(embedUrl("dQw4w9WgXcQ", true).includes("autoplay=1")); // only when asked
    assert.equal(embedUrl("not a video id", false), "");
});

// ---- positions ----

test("positions are clamped onto the tree", () => {
    assert.deepEqual(clampPos(-40, 400), { x: 8, y: 92 });
    assert.deepEqual(clampPos(50, 40), { x: 50, y: 40 });
});

test("garbage positions fall back to the middle", () => {
    assert.deepEqual(clampPos("abc", null), { x: 50, y: 40 });
    assert.deepEqual(clampPos(NaN, undefined), { x: 50, y: 40 });
});

// ---- gift records ----

test("records without a valid video id are rejected", () => {
    assert.equal(checkGift(null).ok, false);
    assert.equal(checkGift("hello").ok, false);
    assert.equal(checkGift({ title: "x" }).ok, false);
    assert.equal(checkGift({ videoId: "!!!", title: "x" }).ok, false);
});

test("records without a title are rejected", () => {
    assert.equal(checkGift({ videoId: "dQw4w9WgXcQ", title: "   " }).ok, false);
});

test("good records come back cleaned up", () => {
    const res = checkGift({
        videoId: "dQw4w9WgXcQ",
        title: "  A Song Title  ",
        artist: "  An Artist  ",
        thumbnail: "https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg",
        message: "  hi  ",
        name: "  sam  ",
        style: "nonsense",
        x: 999,
        y: -5,
        createdAt: 1700000000000,
    });
    assert.equal(res.ok, true);
    assert.equal(res.value.title, "A Song Title");
    assert.equal(res.value.artist, "An Artist");
    assert.equal(res.value.message, "hi");
    assert.equal(res.value.name, "sam");
    assert.equal(res.value.style, ALLOWED_STYLES[0]);
    assert.equal(res.value.x, 92);
    assert.equal(res.value.y, 6);
    assert.equal(res.value.createdAt, 1700000000000);
});

test("long messages are cut down and bad thumbnails dropped", () => {
    const res = checkGift({
        videoId: "dQw4w9WgXcQ",
        title: "Song",
        thumbnail: "data:text/html,<script></script>",
        message: "m".repeat(MESSAGE_MAX + 50),
        style: "ice",
    });
    assert.equal(res.value.message.length, MESSAGE_MAX);
    assert.equal(res.value.thumbnail, "");
    assert.equal(res.value.style, "ice");
});

test("a missing createdAt gets filled in", () => {
    const before = Date.now();
    assert.ok(checkGift({ videoId: "dQw4w9WgXcQ", title: "Song" }).value.createdAt >= before);
});

// ---- small helpers ----

test("only real styles pass through", () => {
    assert.equal(checkStyle("crimson"), "crimson");
    assert.equal(checkStyle("__proto__"), ALLOWED_STYLES[0]);
    assert.equal(checkStyle(undefined), ALLOWED_STYLES[0]);
});

test("watch urls are only built from valid ids", () => {
    assert.equal(watchUrl("dQw4w9WgXcQ"), "https://www.youtube.com/watch?v=dQw4w9WgXcQ");
    assert.equal(watchUrl("../../etc/passwd"), "https://www.youtube.com/");
});

test("video id check is strict", () => {
    assert.equal(isVideoId("dQw4w9WgXcQ"), true);
    assert.equal(isVideoId("dQw4w9WgXc"), false);
    assert.equal(isVideoId("dQw4w9WgXcQ'--"), false);
});
