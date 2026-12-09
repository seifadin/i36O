# 0075. Controls size themselves, never shorter than a tap

- **Date:** 2026-12-09
- **Status:** Accepted
- **Topic:** look

## Context

A control's height came from wherever it sat: the shared field had no padding of its own, so each page gave it one (Daily Reflection's Tailwind classes, the CSE's fixed `2.75rem`, the Reader's), and a field and its button beside it inherited the page's line-height and came out uneven, which pages then pinned by hand. The same search box had a different height on each page.

## Decision

Every control outside a bar — field, search box, button, chip, list row, disclosure heading, ghost button — sizes itself: its words at the interface line-height with one shared padding above and below (fields, buttons, chips, list rows and tabs alike; a disclosure heading keeps its level's own), and never shorter than `--i360-tap-min` (2.75 rem, 44 px: Apple's minimum touch target); its width follows the layout. In a bar or its ⋮ menu a control takes the bar's control height (`docs/adr/0048`). An inline disclosure flows with its text, as a link in a sentence does (WCAG 2.5.8's inline exception). The rule lives once, in `hub/src/page-chrome.css`; pages and the app set only width and position.

## Alternatives

- A fixed height per control: breaks when the text size grows, and the pages' overrides come back.
- Height by screen width: a control's height follows its text and the touch minimum, not the screen; growing on wide screens would misalign it with the text beside it.
- Google's 48 dp: more of a small screen given to rows; 44 px meets both platforms' guidance for controls in content.

## Consequences

- One search box size everywhere; the pages' and the app's control overrides are gone.
- Lists and rows are taller (44 px a row), easier to tap.
- A new control is sized by this rule from the start.
