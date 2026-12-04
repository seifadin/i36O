# 0008. Releases run from local git hooks, not CI

- **Date:** ≤ 2026-08-17 (Phase 12h; exact day not recorded)
- **Status:** Accepted
- **Topic:** release

## Context

The web was first deployed by GitHub Actions. A store submission needs Fastlane, its credentials and the whole toolchain on every run, for a rare and deliberate action, and the first green CI run deployed a broken app (a fresh checkout has no `.env`). For a solo project, CI's audit log and machine independence count for little.

## Decision

Building, deploying and releasing run from the git hooks (`scripts/pre-push-hook.sh`, `scripts/pre-commit-hook.sh`) on the developer's machine. GitHub Actions runs only what must run on a schedule, since no developer machine is always on: the CSE index, the font check, the health check.

## Alternatives

- GitHub Actions for everything: duplicated secrets and toolchains, and nobody at the keyboard for the release questions.

## Consequences

Every push goes through the same checks and questions ([0038](0038-one-release-question.md)). The repo holds only the secrets the scheduled workflows need. A hook must be installed once per clone.
