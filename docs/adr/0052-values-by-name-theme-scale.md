# 0052. Every value comes from the theme by name

- **Date:** 2026-11-14 (`em` in book pages 2026-12-31)
- **Status:** Accepted
- **Topic:** look

## Context

Sizes, colours and speeds were written into each page and the app, and drifted apart.

## Decision

Every size, colour, spacing, corner, shadow, speed and layer is a theme variable; each old value took the nearest step (a tie takes the smaller); fixed sizes remain only for components. A book page's own content is the one place spacing is in `em`: it grows with the reader's text size. The type scale was compared with Material 3 and iOS and kept: every step sits on or beside one of theirs, and the smallest text (14 px) is kinder than theirs, right for Amiri.

## Alternatives

- Values per page: the drift that prompted this.
- Adopt a platform's scale outright: two platforms, one app.

## Consequences

`hub/test/no-hardcoded.test.js` fails on a written-in value: a colour by code or by name, a size, a transition's or an animation's time, a layer, a line height, an opacity. Nothing tappable goes below the smallest text size.
