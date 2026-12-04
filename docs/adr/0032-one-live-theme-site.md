# 0032. One live theme site, with built-in fallbacks

- **Date:** 2026-10-17
- **Status:** Accepted
- **Topic:** look

## Context

Each page had its own colours and fonts, and a change had to be repeated everywhere.

## Decision

Every page, the app and the bot read one stylesheet live from the theme Worker (`theme.css`, the loader, the fonts). Each carries its built-in light colours and a saved copy of the stylesheet, applied before the first paint.

## Alternatives

- Bundle the theme into each page: a colour change needs a rebuild and release of everything.

## Consequences

A colour change is one push, released to users with the Workers ([0038](0038-one-release-question.md)). The theme site being unreachable leaves pages on their saved or built-in colours.
