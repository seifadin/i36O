# 0006. Xcode user-script sandboxing is off for the version script

- **Date:** ≤ 2026-08-17 (Phase 12g; exact day not recorded)
- **Status:** Accepted
- **Topic:** release

## Context

The iOS version and build number are written into `Info.plist` by a Run Script phase. Xcode's user-script sandboxing blocked that write even with the output files declared.

## Decision

`ENABLE_USER_SCRIPT_SANDBOXING = No` for the App target.

## Alternatives

- Pass the version on the command line through Fastlane's `gym`: works only when Fastlane drives the build, not in Xcode, a manual archive or Xcode Cloud.

## Consequences

The version is set the same way whatever starts the build. Turning sandboxing back on breaks it silently.
