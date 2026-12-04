# 0050. Old browsers get a note, not a legacy build

- **Date:** 2026-11-04
- **Status:** Accepted
- **Topic:** app

## Context

A browser older than the build targets showed a blank page.

## Decision

The theme's early script (plain ES5, first on every page) replaces the page with a short Arabic note when the browser has no modules or no `structuredClone`, the stand-in for "older than the targets"; its link goes to the support site.

## Alternatives

- `@vitejs/plugin-legacy` with CSS fallbacks: weeks of work and upkeep for very few users.

## Consequences

A browser just short of the targets may still get no note. The pages' policy forbids testing syntax by `eval`, hence the feature tests.
