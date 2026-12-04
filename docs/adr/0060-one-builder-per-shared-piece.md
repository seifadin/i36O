# 0060. One builder per shared piece, with parity-tested React twins

- **Date:** 2026-11-25
- **Status:** Accepted
- **Topic:** look

## Context

Shared styling alone wasn't enough: hand-written markup for the same component drifted from page to page.

## Decision

Every instance of an entity comes from one source — structure, style and behaviour — varying only in its own content. Each shared piece has one builder in `hub/src/components.js`; the app's React twins are rendered and compared with their builders; tests fail when a page writes a component by hand. A page-only piece is promoted when a second page needs it.

## Alternatives

- Shared CSS classes only: markup drifts.
- React twins without parity tests: two copies.

## Consequences

Small visual changes were accepted for consistency. The components list is generated from the builders ([0062](0062-components-list-generated.md)).
