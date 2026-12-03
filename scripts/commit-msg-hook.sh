#!/usr/bin/env bash
# scripts/commit-msg-hook.sh — runs on every `git commit` after the message is written (installed
# once per clone as a shim, docs/CONTRIBUTING.md). Checks the message with commitlint against
# hub/.commitlintrc.json (the allowed types and scopes); a message that fails stops the commit.

REPO_ROOT="$(git rev-parse --show-toplevel)"
COMMITLINT="$REPO_ROOT/hub/node_modules/.bin/commitlint"

if [ ! -x "$COMMITLINT" ]; then
  echo "✗ commitlint is missing: run (cd hub && npm ci), then commit again."
  exit 1
fi
"$COMMITLINT" --config "$REPO_ROOT/hub/.commitlintrc.json" --edit "$1"
