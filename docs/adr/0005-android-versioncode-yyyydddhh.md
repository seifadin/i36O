# 0005. Android's versionCode is the build time as yyyyDDDHH

- **Date:** ≤ 2026-08-17 (Phase 12g; exact day not recorded)
- **Status:** Accepted
- **Topic:** release

## Context

Each store upload needs a version code higher than the last. Capacitor's defaults never changed, and the same version is sometimes rebuilt several times in a day.

## Decision

`versionName` comes from `package.json`; `versionCode` is the build time as `yyyyDDDHH` — year, day of the year, hour, nine digits (`android/app/build.gradle`). iOS uses the same scheme through a Run Script.

## Alternatives

- `yyyyMMddHH` (ten digits): passes Google Play's 2,100,000,000 ceiling around the year 2100.
- A counter kept by hand: one more thing to remember on every release.

## Consequences

Nine digits stay below Play's ceiling whatever the date, and hour granularity avoids same-day collisions. Codes are always unique, so store notes use Google's `default.txt` rather than per-version files.
