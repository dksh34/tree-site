# Melody Tree

A little site where you gift a song. Search YouTube for a track you like, write a short
note, pick an ornament style, choose a spot on the tree — and it gets hung up for
everyone who visits to see. Gifts are shared through Firebase, so the tree is the same
for everybody.

Its basically reccomending songs you like.

## Running it

```sh
YOUTUBE_API_KEY=your-key npm start     # http://localhost:3000
npm test                               # shared.js tests
```

`.env` works too (it's gitignored) — copy `.env.example` and fill it in.

## Deploying to Cloudflare

The live site runs on Cloudflare Workers: the pages, styles and images are served as
static assets, and `src/index.ts` is the Worker that handles `/api/search` so the
YouTube key never reaches the browser.

```sh
cf dev      # local, reads the key from .dev.vars
cf deploy   # builds and publishes
```

The `YOUTUBE_API_KEY` secret lives in Cloudflare, not in the repo. To change it:

```sh
echo -n "$NEW_KEY" | cf workers secrets update YOUTUBE_API_KEY --worker melody-tree --type secret_text
```
