#!/usr/bin/env bash
# scripts/pre-commit-hook.sh — runs on every `git commit` (installed once per clone as a shim,
# ARCHITECTURE.md §7). First, when a hub/ or app src/ file is staged, it builds the hub
# (the pages, hub/COMPONENTS.md, the catalogue, the decision records' index) and adds what the build
# wrote to the commit (below); a staged decision record alone brings only its index.
# Then, when a native-relevant file is staged (NATIVE_PATTERN) with more than comments changed
# (hub/scripts/native-cosmetic.js), it asks
# for the release version: runtimeVersion derives from package.json's version, so a native
# change released without a bump would leave OTA bundles matched to the wrong binary (ARCHITECTURE.md §7).
# Here, not in pre-push: only pre-commit can still add the bumped package.json to the commit
# being made. pre-push later reads the state file this writes (store submission, Baserow).
# The version question never blocks a commit: 'q' (or 'cancel') skips, and pre-push then falls
# back to its manual prompt. The docs checks and the allow-list check (below) do stop a commit that
# fails them.

set -e

REPO_ROOT="$(git rev-parse --show-toplevel)"
cd "$REPO_ROOT"
# The hooks and their tools (scripts/, hub/node_modules) come from the main worktree, where the shim
# found this script (docs/CONTRIBUTING.md), so a branch without them (`pages`) runs the same checks.
HOOKS="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

# The y/N questions: confirm "<question>" (one key: y, Y or «غ»; scripts/prompt.sh).
source "$HOOKS/scripts/prompt.sh"

source "$HOOKS/scripts/native-pattern.sh"
source "$HOOKS/scripts/pending-release.sh"
source "$HOOKS/scripts/fix-ci-scripts-exec-bit.sh"

STAGED_FILES=$(git diff --cached --name-only)

# The hub build, so a commit never holds a source without what is built from it (ARCHITECTURE.md
# §7): the built pages (public/day|md|cse, the quran page), hub/COMPONENTS.md (which reads the app's
# src/ too) and the catalogue (git-ignored). The build reads the files on disk, not the staged ones:
# with other changes in hub/, src/ or public/ left out of the commit, what it wrote could include
# them — so it is skipped then, with a warning (the push's tests still catch a stale COMPONENTS.md).
# Everything it changes in those folders is its own output, added to this commit. A failing build
# stops the commit (a broken source): fix it and commit again.
BUILD_DIRS=(hub src public)
if echo "$STAGED_FILES" | grep -qE '^(hub|src)/'; then
  if [ -n "$(git diff --name-only -- "${BUILD_DIRS[@]}")" ] \
      || [ -n "$(git ls-files --others --exclude-standard -- "${BUILD_DIRS[@]}")" ]; then
    echo "⚠ Hub build skipped: hub/, src/ or public/ has changes not in this commit:"
    { git diff --name-only -- "${BUILD_DIRS[@]}"; git ls-files --others --exclude-standard -- "${BUILD_DIRS[@]}"; } | sed 's/^/    /'
    echo "  Add them too (git add -A), or build and add by hand: (cd hub && npm run build)"
  else
    echo "→ Hub build (pages, hub/COMPONENTS.md, catalogue)..."
    if ! BUILD_LOG=$(cd hub && npm run build 2>&1); then
      printf '%s\n' "$BUILD_LOG" | tail -20
      echo "✗ Hub build failed — commit stopped. Fix it and commit again"
      echo "  (no hub/node_modules? cd hub && npm ci)."
      exit 1
    fi
    BUILT=$( { git diff --name-only -- "${BUILD_DIRS[@]}"; git ls-files --others --exclude-standard -- "${BUILD_DIRS[@]}"; } )
    if [ -n "$BUILT" ]; then
      git add -A -- "${BUILD_DIRS[@]}"
      echo "✓ Added to this commit, as built:"
      printf '%s\n' "$BUILT" | sed 's/^/    /'
    else
      echo "✓ Hub build: nothing changed."
    fi
  fi
fi

# The decision records' index (docs/adr/README.md) is written from the records by
# hub/scripts/list-adrs.js: a staged record brings it, added to this commit. A record it can't
# read (number, fields, sections) stops the commit.
if echo "$STAGED_FILES" | grep -qE '^docs/adr/[0-9]{4}-'; then
  if ! ADR_LOG=$(node hub/scripts/list-adrs.js 2>&1); then
    printf '%s\n' "$ADR_LOG" | sed 's/^/    /'
    echo "✗ Decision records above can't be indexed — commit stopped."
    exit 1
  fi
  git add docs/adr/README.md
  echo "✓ Decision records' index written and added."
fi

# What users got (CHANGELOG.md's generated part) is written from the history by
# hub/scripts/write-changelog.js on every commit and added to it when it changed: a commit's own
# feat or fix entry appears with the next commit, since a commit can't list itself. A branch without
# the script (`pages`) has no changelog.
if [ -f hub/scripts/write-changelog.js ]; then
  if ! CHANGELOG_LOG=$(node hub/scripts/write-changelog.js 2>&1); then
    printf '%s\n' "$CHANGELOG_LOG" | sed 's/^/    /'
    echo "✗ CHANGELOG.md couldn't be written — commit stopped."
    exit 1
  fi
  if [ -n "$(git diff --name-only -- CHANGELOG.md)" ]; then
    git add CHANGELOG.md
    echo "✓ CHANGELOG.md's generated part updated and added."
  fi
fi

# The docs checks (docs/CONTRIBUTING.md, Documentation). Public files never name a private doc:
# the maintainer's private docs are all named i360-<name>.md, so a staged line naming one stops the
# commit. A staged .md file brings markdownlint over the hand-written docs (.markdownlint-cli2.jsonc)
# and the in-repo link check over every doc outside the books (.markdown-link-check.json); a
# finding stops the commit.
PRIVATE_NAMES=$(git diff --cached -U0 --no-color | grep -E '^\+' | grep -vE '^\+\+\+' \
  | grep -E 'i360-[a-z-]+\.md' || true)
if [ -n "$PRIVATE_NAMES" ]; then
  printf '%s\n' "$PRIVATE_NAMES" | sed 's/^/    /'
  echo "✗ A staged line names a private doc — commit stopped. Public files never point to private ones."
  exit 1
fi

# The guards' allow-list entries (ARCHITECTURE.md §7, The hooks in detail; §8): an entry the staged
# change holds and no parent does (HEAD, and MERGE_HEAD when a merge is being concluded) is an
# exception, which only the maintainer decides: it stops the commit unless he commits with
# I360_ALLOW_ENTRY=1 (docs/CONTRIBUTING.md); the commit-msg hook then writes their fingerprint. Here
# first, so a commit stops before its message is written; the commit-msg hook judges again, with the
# message, and alone for a commit `git merge` makes itself (it runs no pre-commit).
# hub/scripts/allow-list-entries.js: exit 1, its lines are new entries (it checks them itself);
# anything else but 0 stops the commit. The hook that decides lists them, once: this one when it
# stops the commit, the commit-msg hook when the maintainer approves them.
ENTRY_STATUS=0
ENTRY_LOG=$(node "$HOOKS/hub/scripts/allow-list-entries.js" --staged 2>&1) || ENTRY_STATUS=$?
if [ "$ENTRY_STATUS" -eq 1 ]; then
  if [ "${I360_ALLOW_ENTRY:-}" = 1 ]; then
    echo "✓ New allow-list entries, approved (I360_ALLOW_ENTRY=1): the commit-msg hook lists them and writes their fingerprint."
  else
    printf '%s\n' "$ENTRY_LOG" | sed 's/^/    /'
    echo "✗ New allow-list entries above — commit stopped. An exception is the maintainer's decision, never a fix"
    echo "  (ARCHITECTURE.md §8): fix the change, or the maintainer commits it with I360_ALLOW_ENTRY=1."
    exit 1
  fi
elif [ "$ENTRY_STATUS" -ne 0 ]; then
  printf '%s\n' "$ENTRY_LOG" | sed 's/^/    /'
  echo "✗ The allow-list inventory couldn't be read exactly (above) — commit stopped. Fix what it names"
  echo "  (no hub/node_modules? npm ci in hub/), and commit again."
  exit 1
fi
if echo "$STAGED_FILES" | grep -qE '\.md$'; then
  DOC_TOOLS="$HOOKS/hub/node_modules/.bin"
  if [ ! -x "$DOC_TOOLS/markdownlint-cli2" ] || [ ! -x "$DOC_TOOLS/markdown-link-check" ]; then
    echo "✗ The docs checks' tools are missing: run (cd hub && npm ci), then commit again."
    exit 1
  fi
  echo "→ Docs checks (markdownlint, links)..."
  if ! LINT_LOG=$("$DOC_TOOLS/markdownlint-cli2" 2>&1); then
    printf '%s\n' "$LINT_LOG" | grep -E ' error ' | sed 's/^/    /'
    echo "✗ markdownlint found the above — commit stopped."
    exit 1
  fi
  LINK_FAILED=false
  while IFS= read -r DOC; do
    if ! LINK_LOG=$("$DOC_TOOLS/markdown-link-check" -q -c .markdown-link-check.json "$DOC" 2>&1); then
      printf '%s\n' "$LINK_LOG" | sed 's/^/    /'
      LINK_FAILED=true
    fi
  done < <(git ls-files '*.md' | grep -v '^hub/library/')
  if [ "$LINK_FAILED" = true ]; then
    echo "✗ Dead links above — commit stopped."
    exit 1
  fi
  echo "✓ Docs checks passed."
fi

IS_NATIVE=false
if echo "$STAGED_FILES" | grep -qE "$NATIVE_PATTERN"; then
  IS_NATIVE=true
fi

if [ "$IS_NATIVE" = false ]; then
  exit 0
fi

# Xcode Cloud's ci_scripts must stay executable (ARCHITECTURE.md §7); fixed here first, since a fix staged
# now is part of this commit. Called inside `if`: its "nothing to fix" return 1 would
# otherwise trip set -e.
if fix_ci_scripts_exec_bit; then
  echo "  (folded into this commit automatically — no follow-up needed)"
fi

# Native files staged in comments only (hub/scripts/native-cosmetic.js: each one's committed and
# staged versions compared without their comments): no version question. Any doubt asks.
mapfile -t STAGED_NATIVE < <(printf '%s\n' "$STAGED_FILES" | grep -E "$NATIVE_PATTERN")
if git rev-parse -q --verify HEAD >/dev/null \
  && node hub/scripts/native-cosmetic.js HEAD : "${STAGED_NATIVE[@]}" >/dev/null 2>&1; then
  echo "→ Native files staged in comments only — no version question."
  exit 0
fi

STATE_FILE="$REPO_ROOT/.git/i360-pending-release.json"
CURRENT_VERSION=$(node -p "require('./package.json').version")

# A version already chosen for the next store release is kept, said and asked, never in silence; one that
# a store version was already built from is a leftover (scripts/pending-release.sh): a new one is asked for.
case "$(pending_version "$STATE_FILE" "$CURRENT_VERSION")" in
  waiting)
    echo "→ Native change staged. Version $CURRENT_VERSION is already chosen for the next store release."
    if ! { : < /dev/tty; } 2>/dev/null; then
      echo "  No terminal to ask in: it is kept."
      exit 0
    fi
    if confirm "Keep $CURRENT_VERSION? (n: it is in a store already, so this change needs a new one)"; then
      exit 0
    fi
    ;;
  released)
    echo "→ Version $CURRENT_VERSION is already in a store: its leftover release state is not used."
    ;;
esac

echo
echo "→ Native-relevant change staged (android/, ios/, capacitor.config.ts,"
echo "  or package.json/package-lock.json)."
echo "  Current version: $CURRENT_VERSION"

while true; do
  # 'q' cancels on a single key (a version is digits only); anything else reads the rest of
  # the line. 'cancel' still works with Enter.
  read -p "  Enter new version for this release (or 'q' to skip): " -n 1 -r FIRST_CHAR < /dev/tty
  if [[ "$FIRST_CHAR" = "q" ]]; then
    echo
    rm -f "$STATE_FILE"
    echo "  Skipped — this commit will proceed without a version bump."
    echo "  A later store-submission attempt will fall back to the fully"
    echo "  manual prompt, since no version will have been decided."
    exit 0
  fi
  read -r REST_OF_INPUT < /dev/tty
  NEW_VERSION="${FIRST_CHAR}${REST_OF_INPUT}"
  if [[ "$NEW_VERSION" = "cancel" ]]; then
    rm -f "$STATE_FILE"
    echo "  Skipped — this commit will proceed without a version bump."
    echo "  A later store-submission attempt will fall back to the fully"
    echo "  manual prompt, since no version will have been decided."
    exit 0
  fi
  if ! [[ "$NEW_VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
    echo "  ✗ \"$NEW_VERSION\" isn't a valid X.Y.Z version — try again."
    continue
  fi
  # sort -V: "0.13.10" is above "0.13.9".
  HIGHEST=$(printf '%s\n%s\n' "$CURRENT_VERSION" "$NEW_VERSION" | sort -V | tail -1)
  if [ "$HIGHEST" != "$NEW_VERSION" ] || [ "$NEW_VERSION" = "$CURRENT_VERSION" ]; then
    echo "  ✗ $NEW_VERSION is not greater than the current $CURRENT_VERSION — try again."
    continue
  fi
  break
done

echo "→ Calculating release date..."
GREGORIAN_DATE=$(date +'%d-%m-%Y')
HIJRI_DATE=$(node scripts/get-hijri-date.js)

BASEROW_VERSION_STRING="إصدار ${NEW_VERSION} @ ${GREGORIAN_DATE} م / ${HIJRI_DATE} هـ"

# What's new (Google Play and Huawei release notes): everything up to Ctrl+D in one `cat`, so
# a multi-line paste arrives whole, then a line count to confirm; "N" starts over.
while true; do
  echo "  What's new for this release? (Arabic, type or paste freely —"
  echo "  press Ctrl+D on its own line when done):"
  WHATS_NEW=$(cat < /dev/tty)
  if [ -z "$WHATS_NEW" ]; then
    LINE_COUNT=0
  else
    LINE_COUNT=$(printf '%s\n' "$WHATS_NEW" | wc -l)
  fi
  if confirm "Captured $LINE_COUNT line(s). Use this?"; then
    break
  fi
  echo "  Let's try again."
done

echo "→ Bumping package.json to $NEW_VERSION..."
npm version "$NEW_VERSION" --no-git-tag-version > /dev/null
git add package.json package-lock.json

# JSON written by node with the values as arguments: correct escaping of free text, no shell
# quoting. With `node -e`, process.argv is [node, arg1, …] (no script-path slot).
node -e '
const fs = require("fs");
const [, version, baserowVersionString, gregorianDate, hijriDate, whatsNew, stateFile] = process.argv;
fs.writeFileSync(stateFile, JSON.stringify({ version, baserowVersionString, gregorianDate, hijriDate, whatsNew }, null, 2));
' "$NEW_VERSION" "$BASEROW_VERSION_STRING" "$GREGORIAN_DATE" "$HIJRI_DATE" "$WHATS_NEW" "$STATE_FILE"

echo "✓ Version bumped to $NEW_VERSION and staged for this commit."
echo "  Baserow release string: $BASEROW_VERSION_STRING"
echo "  This will be offered automatically when you later confirm a real"
echo "  store submission — no need to re-enter it."
echo
