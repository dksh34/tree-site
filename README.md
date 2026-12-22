# Melody Tree

A little site where you gift a song. Search YouTube for a track you like, write a short
note, pick an ornament style, choose a spot on the tree — and it gets hung up for
everyone who visits to see. Gifts are shared through Firebase, so the tree is the same
for everybody.

The flow: **search → select → customize → preview → place → share.**

## What you need

- Node.js 18 or newer (no npm packages to install — it's plain Node)
- A YouTube Data API v3 key (for search)
- A Firebase project (for the shared tree — without it everything else still works,
  you just can't save gifts)

## Running it

```bash
# unix/mac
YOUTUBE_API_KEY=your-key-here node server.js

# windows (powershell)
$env:YOUTUBE_API_KEY="your-key-here"; node server.js
```

Then open **http://localhost:3000**.

- `npm start` does the same thing (once the env var is set)
- `npm run dev` restarts on file changes
- `PORT=4000` changes the port

Don't open `index.html` straight from disk — the search call goes to `/api/search` on
this server, and ES modules don't load over `file://` anyway.

## Getting a YouTube key

1. Go to https://console.cloud.google.com/
2. Create a project, then **APIs & Services → Library** → enable **YouTube Data API v3**
3. **APIs & Services → Credentials → Create credentials → API key**
4. Paste it into the `YOUTUBE_API_KEY` environment variable when you start the server

The key only ever lives in the server process. It's not in the HTML, not in
`script.js`, and it never gets sent to the browser — `server.js` calls Google on the
backend and forwards only the cleaned-up results.

Notes worth knowing:

- There is **no official public YouTube Music search API**, and this site doesn't
  scrape or reverse-engineer anything. It uses the official YouTube Data API v3 with
  `type=video`.
- Results are YouTube videos, so they're **not guaranteed to be songs**. The hint in
  the search box says so.
- Thumbnails are YouTube's own, displayed from their CDN and linked back to the video.
  Nothing is downloaded or hosted here, and no audio ever plays on this page.

## Firebase setup

The config already lives in `script.js` (browser Firebase config is public project
info, not authorization — the rules do the authorizing).

Two things to turn on:

1. **Authentication → Sign-in method** → enable the ones you want: **GitHub**,
   **Email/Password**, and **Anonymous** (shown as "guest" — a no-frills fallback).
   Gifts can only be written by a signed-in user; any of these counts.
   If a popup gets blocked or you see `auth/unauthorized-domain`, add your domain
   under **Authentication → Settings → Authorized domains** (`localhost` is there
   by default).
2. **Publish the database rules** from `firebase-rules.json` (Realtime Database →
   Rules → paste → Publish).

The rules mean:

- anyone can read gifts
- you can only create a gift while signed in
- nobody can edit or delete somebody else's gift (`owner` has to match your uid)
- only `gold|crimson|ice|mint|violet` styles, 200-char messages, 30-char names,
  sane coordinates, and a real YouTube video id

**Without Firebase configured:** the page still loads, search still works, the preview
and placement still work — but saving shows a setup error and the tree says it's
offline. It does *not* quietly fall back to browser-only storage.

Old message-only records from the previous version of this site are simply ignored by
the new UI (they don't have a `videoId`), so the tree only counts real music gifts.

## Tests

```bash
npm test
```

Covers query validation, mapping of malformed provider responses, position clamping,
gift record validation and the small helpers.

## Files

| file | what it is |
|---|---|
| `index.html` | the page: hero, tree, create dialog, detail dialog |
| `styles.css` | all the styling — the tree and ornaments are pure CSS, no image assets |
| `script.js` | everything the browser does: search, preview, placement, firebase |
| `shared.js` | validation/mapping helpers used by both the page and the server |
| `server.js` | static file server + the `/api/search` YouTube proxy |
| `firebase-rules.json` | Realtime Database rules to publish |
| `test/shared.test.js` | unit tests (`npm test`) |
| `gift*.png`, `tree.png` | leftovers from the old message-tree version, no longer used |

## Privacy-ish bits

Only what's needed to show a result is requested from YouTube (title, channel,
thumbnail, video id). Searches are throttled to 30 per minute per IP. Names and
messages are rendered as plain text — never as HTML.
