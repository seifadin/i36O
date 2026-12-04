# 0042. Big books are built in slices; only nearby pages are rendered

- **Date:** 2026-10-22 (nearby pages 2026-10-26)
- **Status:** Accepted
- **Topic:** reader

## Context

Building a 3,000-page book in one go held a phone's screen for minutes; taps went unanswered while scrolling still worked. A trace then showed the browser itself watching every page for `content-visibility: auto`.

## Decision

Every page exists at once as an empty sheet, filled in short time slices outward from the landing page, taps first; only pages near the screen are left to the browser, far ones skipped.

## Alternatives

- A virtual list (only nearby pages in memory): the biggest saving, but it reworks search, contents and bookmarks — to plan with offline reading.

## Consequences

The browser's own find and screen readers reach only nearby pages (the Reader's search is unaffected); a fast fling may show a blank page for a moment. Search waits for the whole book.
