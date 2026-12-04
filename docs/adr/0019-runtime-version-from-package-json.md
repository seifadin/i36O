# 0019. runtimeVersion follows package.json's version

- **Date:** 2026-09-03
- **Status:** Accepted
- **Topic:** ota

## Context

An OTA bundle must reach only phones whose native shell it fits. `runtimeVersion` was a value bumped by hand; once a native change shipped without a bump, and fresh installs of the new binary applied an old, incompatible bundle.

## Decision

`runtimeVersion` is `package.json`'s version (`capacitor.config.ts`). Version bumps happen only for store releases, and the native version name comes from the same field, so a new runtime lane always comes with a new binary.

## Alternatives

- A separate value bumped by hand: nothing enforced remembering it.

## Consequences

Remembering the version itself is then the risk, closed by the commit hook's question ([0020](0020-version-asked-at-commit.md)). Every store submission also releases its bundle at once, so each new lane is populated.
