# 0020. The version is asked at commit time

- **Date:** 2026-09-04
- **Status:** Accepted
- **Topic:** release

## Context

A native change needs a new version ([0019](0019-runtime-version-from-package-json.md)), and nothing made anyone remember it.

## Decision

The commit hook asks for the version when a staged native file changes more than comments, bumps `package.json`, adds it to the same commit and writes the pending release record; the push hook uses that record for the store submission and Baserow's `Version`.

## Alternatives

- Ask in the push hook: commits are final by then, so a bumped `package.json` would never be part of what is pushed.
- Rely on memory: what failed before.

## Consequences

A version question during JS-only work means something native slipped in. `q` skips; the push then falls back to its manual prompt.
