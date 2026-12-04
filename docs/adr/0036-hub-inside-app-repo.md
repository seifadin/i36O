# 0036. The hub lives inside the app's repo

- **Date:** 2026-10-21
- **Status:** Accepted
- **Topic:** repo

## Context

The pages, the theme, the Workers and the CSE indexer lived in a separate private repo. The app had started to use the shared files, and changes spanned both repos.

## Decision

The hub moved into the app's repo under `hub/`, with its full history, as it was; its own `package.json`; the old repo archived.

## Alternatives

- Two repos with copies or a submodule: cross-repo sync, the same file in two places.

## Consequences

The app imports the shared modules through aliases, so a change in `hub/` can change the app ([0071](0071-fingerprints-decide-releases.md)). Tools that look for optional packages walk up into the app's folder, so the hub pins everything its build uses.
