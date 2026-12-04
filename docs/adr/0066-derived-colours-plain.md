# 0066. Derived colours are plain per-theme colours, never color-mix()

- **Date:** 2026-11-28
- **Status:** Accepted
- **Topic:** look

## Context

Some colours were a theme colour at part strength through `color-mix()`. The build targets' oldest browsers drop such a declaration whole: dividers, a button background and table stripes were missing there.

## Decision

A derived colour is its own theme variable, written as a plain colour per theme; `hub/theme/fallbacks.js` rewrites the plain values when the colour they come from changes.

## Alternatives

- `color-mix()` with a fallback declaration: two values per use.
- Raise the build targets: drops supported iPhones ([0049](0049-shared-build-targets.md)).

## Consequences

The tests and the hook's colour check stop while a derived value is stale.
