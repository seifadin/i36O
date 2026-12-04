# 0007. AGP 9 and Capacitor 9 wait

- **Date:** ≤ 2026-08-17 (Phase 12g; exact day not recorded; confirmed 2026-08-27)
- **Status:** Accepted
- **Topic:** repo

## Context

Android Studio suggests moving to Android Gradle Plugin 9. AGP 9 breaks Capacitor 8 plugin builds; it needs the jump to Capacitor 9 (not yet stable), removing the separate Kotlin plugin declaration and `jcenter()`, and OtaKit's compatibility is undocumented. Capacitor 9 also changes iOS.

## Decision

Stay on AGP 8 with Capacitor 8. R8 shrinking and the optimised resource shrinking are already available there.

## Alternatives

- Move to AGP 9 now: plugin builds break, for no feature the app needs.

## Consequences

The Gradle deprecation warnings stay. Google Play's "upgrade to AGP 9" is a suggestion, not a requirement. Revisit when Capacitor 9 is stable and OtaKit's support is confirmed.
