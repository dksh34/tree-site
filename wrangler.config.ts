// build settings only — Worker settings live in cloudflare.config.ts
// assetsDirectory is wrangler's `assets.directory`: the folder uploaded as
// the site. Here it is the project root, filtered by .assetsignore.
export default {
    assetsDirectory: ".",
};
