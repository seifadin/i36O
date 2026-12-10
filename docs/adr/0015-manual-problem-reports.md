# 0015. Problem reports are manual, with a fixed set of fields

- **Date:** 2026-08-25 (the fields 2026-09-12; the recent errors 2026-12-10)
- **Status:** Accepted
- **Topic:** app

## Context

A crash only reached the console. A report that came in held just the error text and a name, too little to act on.

## Decision

The crash screen, the rollback notice and the load error offer a report button: it copies the report to the clipboard and, when a feedback address is known, opens a prefilled `mailto:`. The report carries the platform (with the Huawei flag), the app version, the OTA build, the time, the time zone (raw, so a China time zone points at a known limit, [0017](0017-china-access-out-of-scope.md)) and the failure's detail.

Each such error (and any other unexpected one, from the global error guard) is also kept on the device, as the report it would have sent then: the newest 5, none older than 7 days. The bar's ⋮ lists them («الأخطاء الأخيرة»), each opening its report with the button — so a notice shown once can still be reported later (2026-12-10: a rollback notice closed before it was reported).

## Alternatives

- A telemetry service (Sentry, a Baserow table, a webhook): an automated system nobody checks is worth as much as the console, for a solo maintainer.
- Declined fields: screen size, uptime, device model and OS version (needs a plugin; user-agent parsing degrades), connection type (no WebKit support), battery, memory, locale, dark mode — none explains this app's failures. Breadcrumbs stay a possible later feature.

## Consequences

Reports arrive only when a user chooses to send one. The clipboard copy is the complete one; a mail body may be cut. A report sent later from the list carries the time and versions of when the error happened, not of when it is sent; the list is short by design (a phone's screen), so an older error may be gone.
