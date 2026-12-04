#!/usr/bin/env bash
# scripts/commit-msg-hook.sh — runs on every `git commit` after the message is written (installed
# once per clone as a shim, docs/CONTRIBUTING.md). Checks the message with commitlint against
# hub/.commitlintrc.json (the allowed types and scopes), then any `Changelog:` trailer's value; a
# message that fails stops the commit.

REPO_ROOT="$(git rev-parse --show-toplevel)"
COMMITLINT="$REPO_ROOT/hub/node_modules/.bin/commitlint"

if [ ! -x "$COMMITLINT" ]; then
  echo "✗ commitlint is missing: run (cd hub && npm ci), then commit again."
  exit 1
fi
"$COMMITLINT" --config "$REPO_ROOT/hub/.commitlintrc.json" --edit "$1" || exit 1

# A `Changelog:` trailer (CHANGELOG.md's heading for a feat or fix, hub/scripts/write-changelog.js)
# takes one of its values; anything else stops the commit.
while IFS= read -r value; do
  case "$value" in
    Changed|Removed|Security|skip) ;;
    *) echo "✗ Changelog trailer \"$value\": use Changed, Removed, Security or skip."; exit 1 ;;
  esac
done < <(git interpret-trailers --parse "$1" | sed -n 's/^Changelog: *//p')
