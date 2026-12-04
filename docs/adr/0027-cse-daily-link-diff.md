# 0027. The CSE index is triggered by a daily diff of the links

- **Date:** 2026-10-14
- **Status:** Accepted
- **Topic:** cse

## Context

The indexer must notice when a link in `i360dbs` is added, removed or replaced.

## Decision

A scheduled run compares the links every day (one ~1 MB read of the table); a weekly full run also compares the sources' fingerprints.

## Alternatives

- Trigger on `Edition`: bumping it makes every installed app download the sciences again, and a forgotten bump misses a change.
- A Baserow webhook → Worker → GitHub dispatch: a possible later upgrade.

## Consequences

A link change reaches the CSE within a day, whether or not `Edition` moved.
