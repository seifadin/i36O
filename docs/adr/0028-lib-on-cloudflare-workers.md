# 0028. lib is served by Cloudflare Workers static assets

- **Date:** 2026-10-15
- **Status:** Accepted
- **Topic:** data

## Context

The CSE's index, the page text, our own books and the Quran data need a free public host: thousands of files, hundreds of MB, read by the pages across origins.

## Decision

An assets-only Worker, `lib`, serves them (`hub/indexer/wrangler.jsonc`).

## Alternatives

- GitHub Pages: the free plan needs a public repo (the repo was private then), and the repo's activity shows who pushed.
- Cloudflare R2: enabling it needs a payment method.
- Firebase Hosting: its monthly transfer quota is shared with the app's site.

## Consequences

Static requests are free and unlimited, within the per-version file count and per-file size limits, which the indexer checks before publishing. A deploy replaces the whole site, so every build carries its headers and `robots.txt`.
