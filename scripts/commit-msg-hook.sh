#!/usr/bin/env bash
# scripts/commit-msg-hook.sh — runs on every `git commit` after the message is written (installed
# once per clone as a shim, docs/CONTRIBUTING.md). Checks the message with commitlint against
# hub/.commitlintrc.json (the allowed types and scopes), then any `Changelog:` trailer's value, then
# the guards' allow-list entries and the `Allow-list-entry:` trailer (below); a message that fails stops the commit.

# The hooks and their tools come from the main worktree, where the shim found this script
# (docs/CONTRIBUTING.md), so a branch without them (`pages`) is checked the same way.
HOOKS="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
COMMITLINT="$HOOKS/hub/node_modules/.bin/commitlint"

if [ ! -x "$COMMITLINT" ]; then
  echo "✗ commitlint is missing: run (cd hub && npm ci), then commit again."
  exit 1
fi
"$COMMITLINT" --config "$HOOKS/hub/.commitlintrc.json" --edit "$1" || exit 1

# A `Changelog:` trailer (CHANGELOG.md's heading for a feat or fix, hub/scripts/write-changelog.js)
# takes one of its values; anything else stops the commit.
while IFS= read -r value; do
  case "$value" in
    Changed|Removed|Security|skip) ;;
    *) echo "✗ Changelog trailer \"$value\": use Changed, Removed, Security or skip."; exit 1 ;;
  esac
done < <(git interpret-trailers --parse "$1" | sed -n 's/^Changelog: *//p')

# The guards' allow-list entries (ARCHITECTURE.md §7, The hooks in detail; §8), judged with the message,
# and here alone for the commit `git merge` makes itself: it runs no pre-commit, and its
# pre-merge-commit runs before git writes MERGE_HEAD, while this hook sees it. New entries need the
# trailer `Allow-list-entry: <their fingerprint>`, which hub/scripts/allow-list-entries.js writes when
# the maintainer commits with I360_ALLOW_ENTRY=1 (--approve; an amend gets it recomputed); any other
# value — one that isn't their fingerprint — stops the commit (the trailer records the maintainer's decision; it
# doesn't prove who made it: ADR 0077). Its exit 1 means new entries
# (it checks its lines itself); anything else but 0 stops the commit.
APPROVE=()
[ "${I360_ALLOW_ENTRY:-}" != 1 ] || APPROVE=(--approve)
ENTRY_STATUS=0
ENTRY_LOG=$(node "$HOOKS/hub/scripts/allow-list-entries.js" --message "$1" "${APPROVE[@]}" 2>&1) || ENTRY_STATUS=$?
if [ "$ENTRY_STATUS" -eq 0 ]; then
  if [ -n "$ENTRY_LOG" ] && [ ${#APPROVE[@]} -gt 0 ]; then
    printf '%s\n' "$ENTRY_LOG" | sed 's/^/    /'
    echo "✓ New allow-list entries above, approved: their fingerprint is the commit's Allow-list-entry trailer."
  fi
elif [ "$ENTRY_STATUS" -eq 1 ]; then
  printf '%s\n' "$ENTRY_LOG" | sed 's/^/    /'
  echo "✗ New allow-list entries above, without their approval — commit stopped. An exception is the"
  echo "  maintainer's decision, never a fix (ARCHITECTURE.md §8): fix the change, or the maintainer commits it"
  echo "  with I360_ALLOW_ENTRY=1, which writes their fingerprint (any other value stops the commit)."
  exit 1
else
  printf '%s\n' "$ENTRY_LOG" | sed 's/^/    /'
  echo "✗ The allow-list check stopped the commit (above): fix what it names, and commit again."
  exit 1
fi
