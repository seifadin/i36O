# 0080. The saved copy also shows while a load is slow

- **Date:** 2026-12-31
- **Status:** Accepted
- **Topic:** data

## Context

The saved copy of the settings ([0069](0069-saved-settings-copy.md)) showed only once a load had failed. With Baserow slow rather than down, the app stayed on its loading sign for up to half a minute with everything it needed already on the device. An empty answer counted as a good load, so it blanked the app and replaced the copy.

## Decision

The saved copy shows when a load fails, as before, and also when one has waited `SAVED_COPY_AFTER_MS`; the load goes on behind it and replaces it when it ends. An empty settings answer or sciences list is a failed load and is never saved.

## Alternatives

- Always show the copy first: a visitor on a good connection sees the list change under their finger at most starts.
- Shorter time limits: a slow but working connection would fail.

## Consequences

The copy still never confirms an update ([0022](0022-readiness-after-data-load.md)). A start on a slow connection can swap the list once, a few seconds in.
