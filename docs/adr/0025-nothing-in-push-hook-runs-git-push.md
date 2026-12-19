# 0025. Nothing inside the push hook runs git push

- **Date:** 2026-10-03
- **Status:** Accepted
- **Topic:** release

## Context

The push hook moves release tags. Pushing a tag from inside the hook, while git's own push was still running, once made GitHub reject the branch after the deploy and OTA release had already gone out.

## Decision

The hook moves tags locally and pushes them only after git's own push has exited. When the hook runs the OTA script, it tells the script to leave the tag to the hook.

## Alternatives

- Push tags inside the hook: works most of the time, and fails in the worst place.

## Consequences

If a push is ever rejected after the hook ran, it is pushed again as usual: the tags go out once git's push has exited, accepted or not, so nothing released is offered again ([ARCHITECTURE.md §7](../ARCHITECTURE.md#releasing), The hooks in detail; 2026-12-19, [0078](0078-store-records-and-tags-on-every-exit.md): on every exit of the hook, which is never skipped).
