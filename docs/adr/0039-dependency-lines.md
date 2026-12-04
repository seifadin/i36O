# 0039. Dependency lines: the newest maintained line, moved deliberately

- **Date:** 2026-10-22
- **Status:** Accepted
- **Topic:** repo

## Context

The app depends on fast-moving tools (Capacitor, Vite, ESLint, wrangler, Fastlane) and some that have stopped (Tailwind 3, OtaKit's plugin 2.x). Dependabot reports advisories in build-time chains that never ship.

## Decision

Stay on the newest maintained line of each dependency (Node and Java on their LTS lines); move up deliberately, one planned sprint at a time; take a release only after about two weeks. Tailwind 3 and Vite 7 are held until a planned build-tools sprint; the advisories only Tailwind 4 fixes are accepted. Never `npm audit fix --force`.

## Alternatives

- Update on every alert or release: unplanned breakage, and fresh releases are where regressions hide.
- `npm audit fix --force`: upgrades past the chosen majors, likely breaking the app.

## Consequences

A known set of build-time Dependabot alerts stays open on purpose; a higher count means a new one to look at.
