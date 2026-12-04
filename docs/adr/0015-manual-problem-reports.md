# 0015. Problem reports are manual, with a fixed set of fields

- **Date:** 2026-08-25 (the fields 2026-09-12)
- **Status:** Accepted
- **Topic:** app

## Context

A crash only reached the console. A report that came in held just the error text and a name, too little to act on.

## Decision

The crash screen, the rollback notice and the load error offer a report button: it copies the report to the clipboard and, when a feedback address is known, opens a prefilled `mailto:`. The report carries the platform (with the Huawei flag), the app version, the OTA build, the time, the time zone (raw, so a China time zone points at a known limit, [0017](0017-china-access-out-of-scope.md)) and the failure's detail.

## Alternatives

- A telemetry service (Sentry, a Baserow table, a webhook): an automated system nobody checks is worth as much as the console, for a solo maintainer.
- Declined fields: screen size, uptime, device model and OS version (needs a plugin; user-agent parsing degrades), connection type (no WebKit support), battery, memory, locale, dark mode — none explains this app's failures. Breadcrumbs stay a possible later feature.

## Consequences

Reports arrive only when a user chooses to send one. The clipboard copy is the complete one; a mail body may be cut.
