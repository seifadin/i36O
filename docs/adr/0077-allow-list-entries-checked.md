# 0077. New allow-list entries are approved through an inventory

- **Date:** 2026-12-19
- **Status:** Accepted
- **Topic:** repo

## Context

Each guard of the shared look lists its exceptions, each with its reason, and an exception is a decision, never a fix ([ARCHITECTURE.md §8](../ARCHITECTURE.md#components-and-icons)). Nothing stopped one being added to get a change through: the rule was text only, and each guard wrote its list in its own shape. Reading the guards' code to find their lists, by lines or by a parser, can always be dodged: a list built out of sight, a key JavaScript drops (`__proto__`), a sample case swapped for a real entry, a list in a file the reader doesn't open.

## Decision

Every guard declares its list through one helper, `exceptions(import.meta.url, 'NAME', { … })` (`hub/test/helpers.js`), and a sample list a test builds is `planted()`. When the tests run with `I360_ALLOW_LISTS_RECORD`, each real list writes its entries as they are at run time; `npm run allow-lists` (`hub/scripts/list-allow-lists.js`) writes them into the inventory `hub/ALLOW-LISTS.md`, one line per entry: its file, list, scope, key and allowed part, never its reason. `hub/scripts/allow-list-entries.js` reads the inventory of a commit and of its parents: a line the commit holds more often than any parent is a new entry. A new entry stops the commit (the commit hook, and the commit-msg hook, which alone sees a merge's other parent) unless the maintainer commits with `I360_ALLOW_ENTRY=1`; the commit then carries the trailer `Allow-list-entry: <fingerprint>`, a hash of exactly its new entries, written by the commit-msg hook; any other value stops the commit. The push hook runs the tests with the lists recorded and stops when they differ from the inventory; and it checks every commit since the last one a push of this clone checked (a fresh clone: the whole history), so a rebase or a cherry-pick (which skip the commit hooks) and a commit made on GitHub then pulled are checked too. The tests run on the checkout's files, so the push compares them with the pushed commit's inventory and stops unless the checkout is that commit. Anything the check can't read exactly stops. A check that can be skipped has a gap, so the hooks are never skipped (CONTRIBUTING.md): the install lines run the main worktree's hooks on every branch, `pages` included, and the `released/` tags are pushed through the push hook, which lets a push without `vite` through untouched ([0078](0078-store-records-and-tags-on-every-exit.md)).

## Alternatives

- A rule in the docs only (as before): nothing stops an exception added by mistake or by an agent.
- Reading the diff's added lines: misses an entry built out of sight, and stops on a reworded reason or a moved entry.
- Reading the guards' code with their parsers: tried first (2026-12-19); each round of testing found another way past it.
- A check only at push: the entry is already in history; the commit is where the maintainer decides.
- A check on GitHub too (a required status check): either `vite` moves only after a check branch passes, which changes the push-and-release flow, or a failure only reports after the fact; the hooks, run on every commit and push and never skipped, are enough.
- A fixed trailer value (`approved`): it approves its commit as a whole, so a commit rewritten by hand keeps it with other entries.

## Consequences

- An exception reaches `vite` only with a commit carrying the fingerprint of exactly it; a reworded reason, a moved line or a merge of approved ones passes; a move to another file is new.
- Adding an entry is three steps: the guard's list, `npm run allow-lists`, the maintainer's commit; a push stops when the second is forgotten.
- A rewrite that changes what a commit adds (a rebase, a fixup, an amend whose new message drops the trailer) stops the push until the maintainer approves the commit again (CONTRIBUTING.md).
- Two limits no hook can close: the trailer records the maintainer's decision but doesn't prove who made it (anyone can compute a fingerprint; only the maintainer commits, and agents can't), and a guard rewritten not to use `exceptions()` at all (a plain object, or `planted()` in its place) is caught only by review.
