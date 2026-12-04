# 0041. The Reader's links open only the i360 library

- **Date:** 2026-10-22
- **Status:** Accepted
- **Topic:** reader

## Context

The Reader's `?file=` once fetched any address. Inside the app it runs on the app's own origin, and most outside hosts forbid cross-site reads anyway.

## Decision

`?file=` opens only our own books and the CSE catalog's links (as our page-split copy from `lib`), on the web too; anything else is refused without being fetched. A file from the device opens as it is.

## Alternatives

- Any address: an open fetcher on the app's origin, failing on most hosts.
- A limit inside the app only: two behaviours for one page.

## Consequences

`connect-src` narrows to the theme site and `lib`. Offline reading will allow saved books through the same single check.
