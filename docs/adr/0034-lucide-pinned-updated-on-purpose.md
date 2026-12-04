# 0034. One icon set, Lucide, pinned and updated on purpose

- **Date:** 2026-10-19 (pinned together 2026-11-25)
- **Status:** Accepted
- **Topic:** look

## Context

The pages mixed Font Awesome, Feather-era and hand-drawn icons. Lucide releases almost daily, mostly new icons, sometimes renames.

## Decision

Lucide everywhere: `lucide-react` for the app, `lucide-static` for the pages, one exact version set together. Updated on purpose — when an icon is wanted, or about quarterly — not on every release.

## Alternatives

- Follow every release: churn in every build for icons nobody uses.
- Keep mixed sets: inconsistent drawing.

## Consequences

A rename fails the tests at one line of `icons.js`; a removal fails the build. Each update adds files to the app's build ([0002](0002-science-icons-all-shipped.md)).
