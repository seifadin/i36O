# 0069. A saved copy of the settings is used when Baserow is down

- **Date:** 2026-11-29
- **Status:** Accepted
- **Topic:** data

## Context

The app read its cached sciences only after `i360dbc` loaded, so a Baserow outage left users online on an error with everything else on the device unused.

## Decision

`i360dbc` is saved after each full load; when a load fails, the saved copy and the cached sciences are shown without change notices or new baselines, and the retries go on. The data sign tells the states apart; during a retry it reuses the existing turning loading sign with the grid's own retry words.

## Alternatives

- No fallback: the error screen.
- A third icon and colour for retrying: one would read as the saved copy, the other as settings, and a colour needs a theme value in all three themes.

## Consequences

A saved copy never counts as a successful load, so it never confirms an update ([0022](0022-readiness-after-data-load.md)). It doesn't help a user who is offline.
