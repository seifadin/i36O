# 0076. Floating boxes are placed by their builder

- **Date:** 2026-12-10
- **Status:** Accepted
- **Topic:** look

## Context

Each page placed its own pop-ups and toasts — a position, a side and a layer in its CSS or Tailwind classes ([ADR 0060](0060-one-builder-per-shared-piece.md) left placement to the page) — so the same kinds of box, a menu opening from a button or a toast at the bottom, were placed again on each page and in the app. A side written per page could follow the wrong direction: Daily Reflection's language list hung from `inset-inline-start`, which follows the list's own `dir="rtl"`, and ran off the screen in English, Turkish and Indonesian until a page rule of its own fixed it (2026-12-10); the CSE's sciences list carried the same `inset-inline-start` rule.

## Decision

Where a floating box sits is its builder's: `box('popup')` and the app's `Popup` take a `place` (`below`, `above`, `bar`, `bar-end`) and a tooltip an `edge`; `box('toast')` and `Toast` a `place` (`above-bar`: above the app's bottom bar, by its measured height, not an estimate); a dialog is centred by a backdrop builder, `box('backdrop')` and `Backdrop`. A pop-up that is neither a dialog nor a tooltip must name its place. The toolbar's ⋮ menu is a pop-up placed `bar`. A side follows the page's direction (`html[dir]`), never the box's own. Pages and app files give a floating box only its size; a guard fails on a position, side, layer, margin or transform given to one, or to the page's own element around one (but `position: relative`, its container).

## Alternatives

- Each page places its own boxes (as before): the same placement written again on every page, and a side that can follow the wrong direction.
- Only a shared rule for the side, the rest left to the pages: fixes the bug, not the repetition.
- The dialog's backdrop and the toast's lift left as the guard's exceptions: two places outside the one rule.
- A placement helper in JavaScript: placement is layout, which CSS does without code.

## Consequences

- Every menu, the search box, the tooltips, the toasts and the dialogs are placed by one rule each; nothing moved on screen from the page rules they replace (a tooltip by less than a pixel), but the app's raised toast, now clear of the divider it overlapped.
- A new floating box gets the right side in every language from the start.
- A page that wants a new kind of place adds it to the builder, for every page.
