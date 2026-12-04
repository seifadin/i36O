# 0059. tanzil is served from our address, and its protection is never bypassed

- **Date:** 2026-11-23
- **Status:** Accepted
- **Topic:** quran

## Context

The quran page opens the exegesis of the verse tanzil's Navigator shows. A page can read another page only from the same origin, and tanzil's mobile view never writes the verse into the address. tanzil's two data scripts refuse requests from other sites by their Referer.

## Decision

The `quran` Worker serves tanzil from our address, beside our page. The Referer check is never bypassed: the Worker never calls those scripts and answers them itself from tanzil's own downloads, published on `lib` verbatim with tanzil's notice and checked byte for byte against tanzil's server.

## Alternatives

- Spoof the Referer: defeats a protection tanzil chose.
- A native WebView plugin: app-only, a store release, a second way to open pages.
- tanzil's official embed with our own verse picker: just another way of typing the verse.

## Consequences

If tanzil changes its page or formats, the reading or the answers break. A request to tanzil for an embed that reports the verse is pending.
