# 0035. The app takes the shared theme switcher

- **Date:** 2026-10-20
- **Status:** Accepted
- **Topic:** look

## Context

A dark/light mode for the app had been researched and declined, and when the app first took the shared theme it was locked to light. The app was then becoming self-contained, with books opening in its own Reader, which already had four themes.

## Decision

The app has the pages' two shared choices — theme (system, light, sepia, dark) and numerals — with their buttons in its bottom bar, and numerals apply to every digit it shows.

## Alternatives

- Light only: the app and its own pages would look different side by side.

## Consequences

Every colour in the app comes from theme variables. A page that must stay light says so (`data-i360-lock`); Botpress's chat is light only, since it gets no theme choice.
