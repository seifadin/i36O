# 0031. The app and its pages share one site

- **Date:** 2026-10-17 (the app joined on 2026-10-23)
- **Status:** Accepted
- **Topic:** system

## Context

The Reader, the CSE and Daily Reflection each had their own Firebase site, and the app another. Browser storage belongs to a site, and `web.app` is a public suffix, so separate sites can never share the theme and numerals choices.

## Decision

The app and its pages are served from one Firebase Hosting site (`APP_ORIGIN`); every earlier address forwards there with a 301, keeping the path and query.

## Alternatives

- Separate sites: no shared settings, and four deploys.
- A custom domain with subpaths: a paid domain.

## Consequences

Choices made on one page apply to all. The site and the forwarders share one project's free quota. Settings saved on an old site started fresh once.
