# 0048. The toolbar is 40 px high

- **Date:** 2026-10-30
- **Status:** Accepted
- **Topic:** look

## Context

The pages' bars were 33 to 57 px high. Material recommends 48 dp and Apple 44 pt.

## Decision

One toolbar height for every bar, the theme's `--i360-toolbar-h` (2.5 rem, 40 px), a middle ground chosen knowingly below both platforms; every button's tap area spans the bar's full height.

## Alternatives

- 48 or 44 px: more of a small screen given to bars.

## Consequences

Buttons are at least 40 px wide where there's room. The Reader's folding levels were rechecked at this height.
