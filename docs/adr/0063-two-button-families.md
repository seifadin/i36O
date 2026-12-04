# 0063. Two button families

- **Date:** 2026-11-28
- **Status:** Accepted
- **Topic:** look

## Context

The pages had toolbar buttons, label buttons, menu buttons and pills, each built its own way.

## Decision

Two families, with the common design-system names: `button` (a pill, outlined or filled) and `ghostButton` (no pill, a fill when hovered, pressed or open; a `menu` variant). Each takes an icon and/or text, icon first, at least one.

## Alternatives

- One family with many options; or the four kinds that existed.

## Consequences

The Reader's «فتح ملف» and the quran page's «تفسير» became pills; every ✕ is an icon-only ghost button.
