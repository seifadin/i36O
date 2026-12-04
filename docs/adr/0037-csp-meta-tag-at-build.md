# 0037. The app's security policy is a meta tag written at build time

- **Date:** 2026-10-21
- **Status:** Accepted
- **Topic:** app

## Context

The app had no Content Security Policy; an earlier review left it out as too easy to break with Google Fonts, Baserow and the translator. Hosting headers reach only the web, not the installed apps, which serve the bundle themselves.

## Decision

A Vite plugin writes a `<meta>` policy into the built `index.html` only: scripts limited to the app's own files plus each inline script by its SHA-256, computed at build; `connect-src` any `https:` (the web's reachability check probes the resource sites themselves); inline styles allowed (the theme's saved copy is an inline `<style>`).

## Alternatives

- A header in `firebase.json`: the web only.
- Hand-maintained hashes: a manual edit for every inline script.
- No policy: the earlier choice.

## Consequences

Web, Android and iOS get the same policy. The tag must follow a plain `<head>`, so Capacitor's bridge stays ahead of it (ARCHITECTURE.md §3).
