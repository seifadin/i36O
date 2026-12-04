# 0021. The Hijri date comes from Dar al-Ifta, with a calculated fallback

- **Date:** 2026-09-04 (one Worker for every page since 2026-10-19)
- **Status:** Accepted
- **Topic:** hijri

## Context

A calculated Islamic calendar can differ by a day from the date announced by sighting. Egypt's Dar al-Ifta combines calculation with an observation committee.

## Decision

Every i360 page and the release record take the Hijri date from Dar al-Ifta through one Worker (`dar-hijri`), which reads it only around the month's end and counts days in between; when it can't be reached, the date is calculated with the browser's `islamic` calendar and labelled approximate (ARCHITECTURE.md §5).

## Alternatives

- Calculation only: no sighting.
- `islamic-umalqura`: tracked Dar al-Ifta more closely in one comparison, but it is still a calculation.
- Each page asking Dar al-Ifta directly: many requests to a site that offers no stable API, and pages disagreeing.

## Consequences

The date can be provisional the day after a 29th. A calculated date in the release record gives a warning, never a failure.
