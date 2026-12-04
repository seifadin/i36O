# 0023. The reachability check stays on the web

- **Date:** 2026-09-09
- **Status:** Accepted
- **Topic:** app

## Context

Before opening a resource whose row asks for it, the app checks that the site answers. On phones the request bypasses CORS; on the web most sites don't allow the app's origin to read the answer, so the check often reports a reachable site as unreachable.

## Decision

The check stays on the web too. Its dialog makes «المتابعة على أي حال» (continue anyway) the default there, and «موافق» the default on phones, where the check is reliable.

## Alternatives

- Skip the check on the web: a platform-specific bypass for a check that sometimes helps there too.

## Consequences

Web users sometimes see a false warning, one tap from going on.
