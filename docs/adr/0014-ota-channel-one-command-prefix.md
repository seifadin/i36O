# 0014. OTA_CHANNEL is a one-command prefix, never exported

- **Date:** ≤ 2026-08-19 (exact day not recorded)
- **Status:** Accepted
- **Topic:** ota

## Context

Test builds must not take the live OTA bundle, so they use a development channel set by `OTA_CHANNEL`. It is read by `npx cap sync`, not by `npm run build`; a long investigation once traced a "broken" build to the variable being set on the wrong command.

## Decision

`OTA_CHANNEL=development` is written as a prefix on `npx cap sync` itself, never `export`ed. Real releases never set it, re-sync without it, and stop if a channel survives into the compiled config.

## Alternatives

- `export OTA_CHANNEL=…` for a session: forgetting to unset it could put a real release on the development channel.

## Consequences

The only possible mistake is forgetting the prefix, which tests against the real channel — visible and harmless. The check before building: the compiled `capacitor.config.json` shows the channel (CONTRIBUTING.md, Test builds).
