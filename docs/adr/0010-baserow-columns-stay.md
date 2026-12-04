# 0010. Baserow columns are never removed

- **Date:** 2026-08-19
- **Status:** Accepted
- **Topic:** data

## Context

Every installed app version, back to the original AppGyver build, reads Baserow on every launch. Some columns are no longer read by the current code (`IconName`, `SmartAppLink`, `i360dbqEOF`).

## Decision

Baserow columns stay, even when unused. Unused fields go from the TypeScript types — a typed field with no reader implies a dependency that doesn't exist — but never from the table.

## Alternatives

- Remove unused columns: no benefit, and a real risk of breaking old installs that still read them.

## Consequences

The tables carry a few dead columns forever. Renaming a column is the same as removing it.
