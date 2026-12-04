# 0055. Code blocks follow the page's theme

- **Date:** 2026-11-16
- **Status:** Accepted
- **Topic:** look

## Context

Code blocks in the Reader and the bot used a dark colour in every theme, one of the few colours outside the theme. Both conventions exist: following the page (GitHub, most reading sites) and dark everywhere (code-heavy docs).

## Decision

Code blocks use the theme's code colour, like inline code as a box; the dark code-block colours were removed from all themes.

## Alternatives

- Dark in every theme: suits code-heavy docs; books aren't.

## Consequences

One colour fewer per theme.
