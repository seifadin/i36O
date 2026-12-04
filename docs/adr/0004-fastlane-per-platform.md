# 0004. One Fastlane setup per platform

- **Date:** ≤ 2026-08-17 (Phase 12g; exact day not recorded)
- **Status:** Accepted
- **Topic:** release

## Context

Android and Huawei builds need only the Codespace; iOS builds need a Mac. The two are never worked on in the same environment.

## Decision

Fastlane lives in `android/fastlane/` and `ios/fastlane/`, each with its own Fastfile.

## Alternatives

- One root Fastfile with both platforms: Fastlane parses the whole file before running anything, so a broken edit in one platform's block would stop the other platform's lanes from loading, for a shared entry point no environment can use.

## Consequences

Each platform's lanes can be edited and run alone. Shared release logic lives in scripts both call (`scripts/release-to-otakit.sh`), not in Fastlane.
