# 0013. The live iOS build is always Xcode Cloud's

- **Date:** 2026-08-19
- **Status:** Accepted
- **Topic:** release

## Context

iOS builds can come from Fastlane on a Mac or from Xcode Cloud. Xcode Cloud stamps its own sequential build number and offers no hook into it; Fastlane uses the much larger `yyyyDDDHH` ([0005](0005-android-versioncode-yyyydddhh.md)). Apple requires build numbers to rise within a version.

## Decision

The build submitted for release is always an Xcode Cloud build; Fastlane builds are for local testing and TestFlight.

## Alternatives

- Release Fastlane builds: once a high `yyyyDDDHH` went live, every ordinary Xcode Cloud build after it would be refused.
- Offset Xcode Cloud's number in its settings: an offset, not a fix.

## Consequences

Mixed numbers coexist harmlessly in TestFlight. iOS releases start with a manual Xcode Cloud build (ARCHITECTURE.md §9).
