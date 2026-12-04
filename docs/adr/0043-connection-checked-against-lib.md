# 0043. The connection is checked against lib, never navigator.onLine

- **Date:** 2026-10-22
- **Status:** Accepted
- **Topic:** reader

## Context

The Reader shows whether its library can be reached. Android's WebView never updates `navigator.onLine` without a permission the app didn't declare, and Wi-Fi without internet reads as online.

## Decision

The connection icon asks `lib` itself with a small uncached request: on opening, on returning to the front, at an interval while visible, on the online event and after a failed download. The offline event turns it red at once.

## Alternatives

- `navigator.onLine` and its events: wrong on Android and on captive Wi-Fi.

## Consequences

The icon answers the real question: can the library be read? Adding the permission in a store release doesn't change this.
