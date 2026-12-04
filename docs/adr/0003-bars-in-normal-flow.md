# 0003. The search bar and bottom bar stay in normal flow, not fixed

- **Date:** ≤ 2026-08-17 (Phase 9; exact day not recorded)
- **Status:** Accepted
- **Topic:** app

## Context

A tooltip of the bottom bar's switch overflowed the screen. Fixing the search bar and bottom bar to the viewport with `position: fixed` was tried as extra robustness, and content kept ending up hidden underneath them.

## Decision

The search bar and bottom bar are ordinary rows at the end of the page's flex layout. The tooltip was fixed at its own cause (`ToggleItem`'s alignment).

## Alternatives

- `position: fixed`: tried and reverted — speculative robustness that cost several rounds of debugging.

## Consequences

Normal flow can't overlap content by construction. A similar idea later should start from the cause of the bug, not from fixing the bars in place.
