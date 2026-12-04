# 0002. Science icons: every Lucide icon shipped, loaded by name, preloaded by tier

- **Date:** ≤ 2026-08-17 (Phase 9; exact day not recorded; tiers 2026-08-25)
- **Status:** Accepted
- **Topic:** app

## Context

Each science's icon is named in Baserow and can change at any time without a release. Loading every icon at start-up blocked the main thread; loading each on its first tap brought a burst of requests when a category opened.

## Decision

The build ships every Lucide icon as its own file and the app loads icons by name (`iconsLoader.ts`, `import.meta.glob`). As soon as the sciences arrive, the major icons load; intermediate and minor ones follow at idle time. Never lazily per tap.

## Alternatives

- An allowlist of the icons in use: smaller output, but it ties the app's build to Baserow's live data — the wrong direction of coupling. Reconsidered once, after OTA made rebuilds cheap, and declined again.
- Preload everything at once, or load per tap: the two problems above.

## Consequences

`dist/` carries a few thousand small icon files (no runtime cost: only those named are fetched). A Lucide update adds files to every build ([0034](0034-lucide-pinned-updated-on-purpose.md)).
