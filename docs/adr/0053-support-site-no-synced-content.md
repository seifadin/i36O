# 0053. The support site holds no synced content

- **Date:** 2026-11-15
- **Status:** Accepted
- **Topic:** system

## Context

The support site (WordPress.com, free plan) carried the events list, the app version and the content edition, each a copy to keep in step by hand.

## Decision

The events moved to Daily Reflection (the site links there); the version and edition were removed. Only the minimum requirements stay on the site, kept by hand.

## Alternatives

- An RSS feed into the site: the free plan's block shows at most 20 items with short plain-text excerpts.
- The WordPress.com API: token lifetime unclear.
- Moving the support page into the app's site, or paid redirects and plugins.

## Consequences

Nothing to sync; the requirements carry a warning where they are stated (ARCHITECTURE.md §9).
