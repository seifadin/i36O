# 0046. Plain .js ES modules everywhere

- **Date:** 2026-10-29
- **Status:** Accepted
- **Topic:** repo

## Context

The hub's scripts were CommonJS, the app's ES modules; some pages' scripts had to load as plain browser scripts.

## Decision

Every JavaScript file is an ES module with a plain `.js` extension (`"type": "module"`): no `.mjs`, no `.cjs`, no mixed module systems.

## Alternatives

- `.mjs` / `.cjs` side by side: works, but two conventions in one repo.

## Consequences

One format across the repo. The pages' scripts are bundled by esbuild ([0047](0047-pages-one-html-inline-scripts.md)), so none must load as a plain browser script.
