# 0067. One card-footer builder, not a whole-card builder

- **Date:** 2026-11-28
- **Status:** Accepted
- **Topic:** day

## Context

Daily Reflection's verse and hadith cards share their parts (header, contents, citation, reference, source, status), but only the footer was hand-written per card, so spacing drifted. The five cards don't share one full layout.

## Decision

A `cardFooter` builder for every card with that pattern: one divider, rows in the card's colour, each optional; an empty row hides itself, so no script hides rows.

## Alternatives

- A whole-card builder: options per card, or serving two cards only.

## Consequences

Contents stay per card; a test fails if the page writes a footer by hand.
