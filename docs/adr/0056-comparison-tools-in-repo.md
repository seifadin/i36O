# 0056. Comparison tools live in the repo; Playwright stays outside

- **Date:** 2026-11-16
- **Status:** Accepted
- **Topic:** repo

## Context

Every sprint rebuilt its browser checks from scratch, and scratch files vanish with the session.

## Decision

The step, pixel, sweep, safe-area and style checks live in `hub/tools/compare/`, dev-only, never built or shipped. Playwright is not a repo package: a global install is found by itself.

## Alternatives

- Playwright as a dev dependency: about 150 MB, and one more Dependabot source.
- Rebuild the checks each time: lost work.

## Consequences

The tools run where Playwright is installed. A runner picks the checks a change can affect by comparing what is built.
