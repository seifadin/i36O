# 0009. No service worker

- **Date:** 2026-08-17
- **Status:** Accepted
- **Topic:** app

## Context

`vite-plugin-pwa` was listed but never registered. Browsers no longer need a service worker for installability. The app aggregates outside links: a service worker caches only the app's own requests and can't make an outside site work offline.

## Decision

No service worker; the plugin was removed.

## Alternatives

- A service worker for offline use: nothing useful to show offline, and a stale cached copy of the app is one more way for an update to go wrong.

## Consequences

A Baserow outage while online is covered by the saved settings copy ([0069](0069-saved-settings-copy.md)), not by offline support. Offline reading, a planned version of its own, would reopen this decision.
