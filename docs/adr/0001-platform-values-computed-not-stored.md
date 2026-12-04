# 0001. Platform values are computed where needed, never stored

- **Date:** ≤ 2026-08-17 (Phase 9; exact day not recorded)
- **Status:** Accepted
- **Topic:** app

## Context

Several choices depend on the platform: which store link, which bot and search variant, whether Huawei services apply. Early on these were kept as state, and the same decision was written by hand in two components; the copies drifted apart into a bug, and a stored value trailed one render behind the switch it depended on.

## Decision

Derived platform values are plain synchronous functions (`computeIsGMSorApple`, `computeUseHuawei`, `resolveEffectiveOS` in `src/hooks/usePlatform.ts`), called where the value is needed. Only the inputs (`useWeb`, `isChina`, `useHMS`, `simIOS`) are state.

## Alternatives

- Store the derived values in the app's context: one render of lag after every switch, and a second place to keep in step.
- Let each component decide for itself: the copies drift.

## Consequences

Callers always get a fresh answer; a new platform rule is added once. A second hand-written copy of one decision is worth flagging even before it is shown to be wrong.
