# 0079. The bot follows the device's light or dark mode

- **Date:** 2026-12-28
- **Status:** Accepted
- **Topic:** bot

## Context

Botpress draws the chat on its own page, which can't see the theme chosen in the app ([0035](0035-app-takes-theme-switcher.md)), so the bot was kept light. That page follows the device's dark mode whatever the bot's settings say, and the app does too until a reader picks a theme by its button. A theme's colours are chosen by the page's `data-theme`; the bot's page has none, and only CSS of ours runs there.

## Decision

The bot shows the theme's own light or dark colours, as the device. `theme.css` holds the dark colours a second time, for a page with no `data-theme` on a dark device; `hub/theme/fallbacks.js` writes them from the dark theme, and a test fails when the two differ.

## Alternatives

- Light only: the bot stays light beside a dark app.
- The dark colours in a file of their own: one more file and import, and an exception in the guard against fixed colours, to spare the pages a block they never use.
- `light-dark()`, one line for both: not in the older browsers the app supports, and no room for sepia.
- Following the app's theme button: needs the chat on a page of our own.

## Consequences

- The bot and the app look alike until a reader picks a theme by the button; the bot then still follows the device. This replaces what 0035's consequences say of the bot.
- A dark colour is changed in one place, then `node theme/fallbacks.js --write`.
