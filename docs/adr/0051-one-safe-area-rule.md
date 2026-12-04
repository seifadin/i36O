# 0051. One safe-area rule, with a gap that follows the room

- **Date:** 2026-11-08
- **Status:** Accepted
- **Topic:** look

## Context

Each page handled screen insets its own way, mostly top and bottom only. A foldable iPhone puts the status bar in a strip down one side, so side insets are uneven.

## Decision

One rule for all four sides on every page and the app: each edge's inset plus one shared gap, `--safe-gap`, a `clamp()` that grows with the room there is; a small set of classes in `page-chrome.css`.

## Alternatives

- A fixed 1 rem gap: tight on wide screens, generous on small ones.
- Each page its own padding: what failed on the foldable.

## Consequences

A page using the rule sets no padding of its own on those sides; positioned parts keep their own insets.
