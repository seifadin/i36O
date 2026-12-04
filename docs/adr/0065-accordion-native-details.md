# 0065. The science accordion is native details, with the app's flat look

- **Date:** 2026-11-28
- **Status:** Accepted
- **Topic:** look

## Context

The app's science list (flat rows) and the CSE's results (cards and insets) were two different accordions.

## Decision

One `disclosure` builder: the browser's `<details>` and `<summary>`, no script, no animation; the app's flat full-width rows with a divider between each. Each side keeps its own data and behaviour (the app keeps one science open; the CSE several).

## Alternatives

- A scripted accordion: more code, and screen readers need it announced by hand.
- The CSE's cards: two looks for one thing.

## Consequences

Screen readers announce open and closed by themselves. No control may sit inside a heading (a button in a summary also toggles it).
