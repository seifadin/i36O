# 0029. The live build on lib is the indexer's cache

- **Date:** 2026-10-16
- **Status:** Accepted
- **Topic:** cse

## Context

Re-downloading every source on every run takes minutes and strains the sources. The unchanged text must come from somewhere.

## Decision

The indexer reads the previous build back from `lib` and reuses its text when the extractor and book format haven't changed. Nothing generated is committed or kept in an Actions cache.

## Alternatives

- GitHub's Actions cache, or a cache in the repo: a second copy that can disagree with what is live, and repo growth.
- R2: needs a payment method.

## Consequences

One source of truth for what is published. Without a previous build (or with `--previous dist` locally), everything is downloaded.
