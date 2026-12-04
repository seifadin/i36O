# 0062. The components list is generated from the code

- **Date:** 2026-11-28
- **Status:** Accepted
- **Topic:** look

## Context

No complete list of the components existed; parts of it lived in several docs.

## Decision

`hub/COMPONENTS.md` is written from the code by every hub build (builders, placeholders, classes, React twins, uses), with a dev-only visual catalogue beside it; a test fails when the file is stale.

## Alternatives

- A hand-written list: falls behind.

## Consequences

The list can't drift. It is build output, not a place to write facts.
