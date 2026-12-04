# 0064. A search box holds only what acts on the query

- **Date:** 2026-11-28
- **Status:** Accepted
- **Topic:** look

## Context

The search boxes held different controls inside their pill.

## Decision

Inside the pill, only what acts on the query (clear, search); actions on the results or a panel sit beside it — the common practice of Google, Material, iOS and browser find bars. Every box is a field box holding an in-box field.

## Alternatives

- Keep each box's own arrangement.

## Consequences

The app, the Reader and the CSE share one search-box structure and behaviour.
