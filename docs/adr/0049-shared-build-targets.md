# 0049. One shared list of build targets

- **Date:** 2026-11-04
- **Status:** Accepted
- **Topic:** repo

## Context

The app's build and the hub's build each chose browsers. Vite's default (late-2022 browsers) cut off iPhones that stop at iOS 15, which Capacitor 8 still supports.

## Decision

`hub/build-targets.json` lists the browsers both builds write for: Vite's default plus Safari 15. The real minimum is Safari 15.4, where `h-dvh`, `:has()` and `.at()` arrived.

## Alternatives

- Each build its own targets: the app and its pages could need different browsers.

## Consequences

Newer CSS (`color-mix()`, `:dir()`) and syntax (lookbehind) are avoided or guarded ([0066](0066-derived-colours-plain.md)). When the minimum changes, the requirements on the support site change too.
