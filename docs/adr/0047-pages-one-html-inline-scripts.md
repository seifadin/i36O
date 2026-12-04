# 0047. Each hub page is one HTML file with its scripts inline

- **Date:** 2026-10-29
- **Status:** Accepted
- **Topic:** repo

## Context

The pages need a strict security policy, must work from a file on disk and keep working offline once loaded, and share many modules.

## Decision

esbuild bundles each page's script with everything it imports into one inline script; each page has two inline scripts (the theme's early script and its bundle), both allowed by hash.

## Alternatives

- External script files: a policy by source, more requests, and a page that doesn't work from disk.

## Consequences

The built pages are build output, never edited by hand: a hand edit changes a hash and the browser blocks the script. A comment written inside an object literal survives into the page.
