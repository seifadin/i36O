# 0022. An update is confirmed only after a data load

- **Date:** 2026-09-06 (the network rule 2026-11-16; leaving the page and the data address 2026-12-31)
- **Status:** Accepted
- **Topic:** ota

## Context

OtaKit rolls a bundle back if the app doesn't confirm it in time. Confirming on start-up only proves the script ran; a bundle that couldn't load data was marked healthy. Later, a slow but working connection was taken for a broken bundle and rolled back.

## Decision

The app confirms only after a successful data load, and never after an unrecovered JS error, even with the network down. Without that load, one still on its way, or one that failed for a reason that isn't the bundle's (the network, or an empty answer), confirms too, provided the build has a usable data address: shortly before OtaKit's timeout, and before the app is left for one of its own pages, which ends the wait. A load that failed for another reason is confirmed only when a last check finds the device or the data source unreachable. A missing or invalid data address is the bundle's own fault and is never confirmed. The timeout and the safety net's delay share one file (`ota-timing.json`).

## Alternatives

- Confirm at start-up: rollback never fires for a bundle that can't load data.
- Treat any late load as a broken bundle: slow networks roll back good updates.
- Confirm only at the timeout: a user who opens an own page before it never confirms, and a good update is rolled back.

## Consequences

A harmless JS error while offline can roll a good update back; it returns with the next one. A saved settings copy never confirms an update ([0069](0069-saved-settings-copy.md)). The rule can only be tested on a phone (OtaKit's web part does nothing).
