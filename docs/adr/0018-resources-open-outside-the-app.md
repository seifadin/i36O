# 0018. Resources open outside the app, not in an in-app page

- **Date:** 2026-09-03
- **Status:** Accepted
- **Topic:** app

## Context

Resources first opened in an in-app iframe page. A page can't read a cross-origin iframe's address or its load errors (a browser security rule), so "home", refresh, the address bar and share went stale, and blocked pages showed raw errors; detection attempts misfired on working pages.

## Decision

Resources open in the OS browser overlay on phones (`@capacitor/browser`) and in a new tab on desktop, decided in one place (`src/lib/openResource.ts`). Sites known to need it are pre-vetted into `inWebList` / `URIschemes`. The in-app page was deleted. The exceptions are the app's own pages (ARCHITECTURE.md §3).

## Alternatives

- Keep the iframe with detection of blocked pages: no universal way to read `net::ERR_*` codes.
- Embedded-WebView plugins that report URL changes: native, store releases, for features the system overlay already gives.
- A Huawei `market://` link for store pages: stayed inside the app when launched from the WebView; plain links kept.

## Consequences

The overlay brings its own address bar, share and close. Desktop and app-store mode always open a new tab.
