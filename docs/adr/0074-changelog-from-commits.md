# 0074. CHANGELOG.md is written from the commits by the commit hook

- **Date:** 2026-12-04
- **Status:** Accepted
- **Topic:** release

## Context

CHANGELOG.md was written by hand, so what users got was said twice: in the `feat` and `fix` subjects and again in the file.

## Decision

The top of CHANGELOG.md is generated from the `feat` and `fix` subjects since the hand-written record ended, grouped by store version. An entry that belongs under Changed, Removed or Security, or nowhere, says so in a `Changelog:` trailer; older commits are left out through a skip list. The commit hook writes the file on every commit and commits it with that commit. The hand-written record below stays as it was.

## Alternatives

- New commit types for changed, removed and security entries: the Conventional Commits types and the commitlint rules would change for a changelog heading.
- Generate it on demand, or don't store it: the file in the repo would be out of date or missing.
- Rewrite old commits to fix their subjects: rewrites published history.

## Consequences

A commit can't list itself, so its entry appears with the next commit. The subject of a `feat` or `fix` is what users read. A shallow clone has no history, so the check that the file is current is skipped there.
