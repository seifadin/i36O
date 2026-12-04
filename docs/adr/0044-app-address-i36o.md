# 0044. The app's address is i36o.web.app

- **Date:** 2026-10-23
- **Status:** Accepted
- **Topic:** system

## Context

The app's address was `i360-e.web.app`, held as never to change because `i36o` looked unavailable: Firebase's console wants at least six characters. The command line created the site `i36o` anyway.

## Decision

The app moved to `i36o.web.app`; `i360-e.web.app` and the other old addresses forward with a 301, keeping the path and query.

## Alternatives

- Keep `i360-e.web.app`.
- A custom domain: paid.

## Consequences

The address is held as never to change again (its value: `hub/src/sites.js`). The site can't move between projects or be recreated after deletion — it is never deleted. Web users' settings started fresh once.
