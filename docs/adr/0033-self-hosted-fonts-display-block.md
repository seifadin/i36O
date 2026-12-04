# 0033. Fonts are self-hosted, with font-display: block

- **Date:** 2026-10-17 (`block` since 2026-08-28)
- **Status:** Accepted
- **Topic:** look

## Context

Amiri and Amiri Quran came from Google Fonts. With `swap`, the fast-rendering privacy dialog caught the font change mid-view and reflowed.

## Decision

The fonts are served from the theme site, every face `font-display: block`; the privacy dialog also waits for the data to settle.

## Alternatives

- Google Fonts: a third party on every page, and outside the pages' security policy.
- `font-display: swap`: visible reflow; `document.fonts.ready` and `.load()` both failed on real devices.

## Consequences

Text can be invisible for a moment on a slow first load. Font updates are a deliberate step with their own check (CONTRIBUTING.md).
