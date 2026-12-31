# 0078. Each store records its build, and the release tags go out on every exit

- **Date:** 2026-12-19 (declined submissions 2026-12-31)
- **Status:** Accepted
- **Topic:** release

## Context

The push hook records what users last received in `released/<target>` tags ([0071](0071-fingerprints-decide-releases.md)), pushed once git's own push has exited ([0025](0025-nothing-in-push-hook-runs-git-push.md)). Store submissions had no record: a push rejected after a submission, then pushed again, asked the store question again, and a `y` sent the same build twice, as did a later OTA failure after the fallback had already reached one store. The tags were pushed only when the hook reached its end, so a hook stopped after a release lost the record, and the next push's fetch brought the older tag back. The old way round, `git push --no-verify` after a rejected push, skipped every check ([0077](0077-allow-list-entries-checked.md)).

## Decision

Each store has its own record, `released/stores-google` and `released/stores-huawei`, holding the fingerprint of what its build ships: the native files as git stores them at the pushed commit, and the phones' bundle. A record moves right after that store's own submission succeeds. Both the native change's store question and the OTA-failure fallback offer only the stores whose record differs from this build. The moved tags are pushed on every exit of the hook — the end, a stop, an error or a Ctrl-C — once git's own push has exited, through the push hook, which lets a push without `vite` through untouched. These records live in `scripts/release-records.sh`, sourced by the hook and tested on their own.

## Alternatives

- `git push --no-verify` after a rejected push (as before): skips every check of that push.
- One record for both stores: a partial submission (one store accepted, the other failed) records nothing, and the next push sends the accepted one again.
- Records of the native files only: a fallback ships a new bundle they don't cover, so it couldn't tell a store that already has it.
- Keyed on the commit: a rebase that changes nothing users get would offer the stores again.

## Consequences

- A store never gets the same build twice through the hook. A failed submission stops the push, so the next push offers it again. A declined one lets the commit through: its question comes back only with the next push that changes a native file, and until then the hook names the waiting native files before every release by OTA, compared from the last store version's `vX.Y.Z` tag, and says when no store has the current version yet.
- A native change in comments only (counted in the fingerprint) asks no store question anyway ([0072](0072-native-changes-from-source-diff.md)).
- The first push with these records has none yet, so it asks as before.
- If the detached tag push itself fails (the machine offline), the next push's fetch brings the older tag back and offers that release again.
