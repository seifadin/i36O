# 0016. Layout by measurement, no width breakpoints

- **Date:** 2026-08-31
- **Status:** Accepted
- **Topic:** look

## Context

The app's title wrapped on a narrow phone. Two fixes with width thresholds (`clamp()`/`vw`, then steps at fixed widths) each moved the mistake to another device, since phones cluster between 360 and 430 CSS pixels.

## Decision

No layout is tied to a screen width. Sizes are measured or follow the room there is, in `rem`: the title tries the theme's sizes largest first and keeps the one that fits; toolbars fold by measuring; columns appear where they fit.

## Alternatives

- Media-query breakpoints: simple, but a threshold always sits just wrong for some real device.

## Consequences

Layout code measures and re-measures (on resize, when fonts load). A small safety margin covers sub-pixel ties. Width sweeps in the comparison tools check the result.
