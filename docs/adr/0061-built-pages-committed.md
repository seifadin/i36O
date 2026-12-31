# 0061. Built pages are committed; the hub build runs in the commit hook

- **Date:** 2026-11-28
- **Status:** Accepted
- **Topic:** repo

## Context

A change once shipped without its line because the patch left out the built page, on the wrong belief that the push rebuilds hub pages. The push never builds them.

## Decision

The built pages stay in git, and the commit hook runs the hub build whenever a `hub/` or `src/` file is staged, adding what it wrote to the same commit.

## Alternatives

- Build at push or deploy time: what is committed would differ from what ships.
- Leave built pages out of git: the app's build copies them from `public/`.

## Consequences

A pushed `vite` never holds a source without its output. The commit's build is skipped, with a warning, while those folders hold changes left out of the commit, so a single commit can; the push's comparison catches it.
