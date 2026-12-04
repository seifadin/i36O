# 0022. An update is confirmed only after a data load

- **Date:** 2026-09-06 (the network rule 2026-11-16)
- **Status:** Accepted
- **Topic:** ota

## Context

OtaKit rolls a bundle back if the app doesn't confirm it in time. Confirming on start-up only proves the script ran; a bundle that couldn't load data was marked healthy. Later, a slow but working connection was taken for a broken bundle and rolled back.

## Decision

The app confirms only after a successful data load with no unrecovered JS error. Shortly before OtaKit's timeout, a load still on its way, or one that failed only for network reasons, confirms anyway. The timeout and the safety net's delay share one file (`ota-timing.json`).

## Alternatives

- Confirm at start-up: rollback never fires for a bundle that can't load data.
- Treat any late load as a broken bundle: slow networks roll back good updates.

## Consequences

A saved settings copy never confirms an update ([0069](0069-saved-settings-copy.md)). The rule can only be tested on a phone (OtaKit's web part does nothing).
