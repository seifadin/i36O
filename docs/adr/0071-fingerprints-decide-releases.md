# 0071. Fingerprints alone decide what is released; every push builds

- **Date:** 2026-11-30 (one check instead of three on 2026-12-03)
- **Status:** Accepted
- **Topic:** release

## Context

Three mechanisms answered "does what users have differ?": lists of which files matter, a separate tag for the OTA script, and per-target fingerprints. They had to agree and didn't always; a list once missed a file the bundle imported, and the hook published Workers on a comment-only push.

## Decision

Each target (each Worker, the web, the phones) is released only when the fingerprint of its built output differs from the one in its `released/<target>` tag, and every push to `vite`, the one permanent branch, builds. The hook and every OTA path use the same check.

## Alternatives

- Keep the file lists as a build gate: the build takes about 20 seconds, so the lists saved little.
- Decide from `git diff` of the sources: where a build exists, comparing the output is stronger — it sees dependency and config changes and ignores comments.

## Consequences

No list of files can be forgotten. A declined release is offered again on the next push. Xcode Cloud can read the tags but not move them.
