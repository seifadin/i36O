# 0054. Device storage holds JSON only

- **Date:** 2026-11-16
- **Status:** Accepted
- **Topic:** app

## Context

Older bundles saved some values as plain text, newer code as JSON. An upgrade step converted them on every start.

## Decision

Device storage holds JSON only. The theme's early script removes any `i360…` value that doesn't parse as JSON; nothing is converted, and the conversion code went.

## Alternatives

- Convert old values: the same code size, kept forever.

## Consequences

Older devices lost their theme and numerals choices once. The app's storage keys are never renamed; values outside the `i360` prefix (OtaKit's) are left alone.
