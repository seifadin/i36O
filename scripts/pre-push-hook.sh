#!/usr/bin/env bash
# scripts/pre-push-hook.sh — runs on every `git push` (installed once per clone as a shim,
# ARCHITECTURE.md §7). Only `vite` does anything; other refs (branches, tags) push untouched.
# In order:
#   1. hub tests (hub/) and app tests (src/ and the app's config), when this push changes them, then
#      the allow-list entries of every pushed commit (approved or not) — a failure stops the push
#   2. the hub Workers (hub/scripts/workers.js) whose fingerprint differs from what users have:
#      their checks — a failure stops the push
#   3. build, preview deploy (a check), then ONE question releasing everything that differs from
#      users' last release — the Workers, the web and, for a change that isn't native, the phones
#      by OTA; nothing differing (a comment-only change), no question (ARCHITECTURE.md §7)
#   4. native changes (more than comments: hub/scripts/native-cosmetic.js): their own store and
#      OTA questions, the store one only when the native files differ from a store's last
#      submission (its released/ record), submitting to that store only; a plain push never
#      submits to a store
# Rule: automatic for what nobody sees, asked for what users see; checks stop the push,
# releases only warn. Runs here rather than in CI (ARCHITECTURE.md §7).

set -e

# Fixed settings, named once.
PREVIEW_CHANNEL="pwa-test"                   # the Firebase preview channel
PREVIEW_EXPIRES="30d"                        # its lifetime (Firebase's maximum)
GOOGLE_NOTES_DIR="android/fastlane/metadata/android/ar/changelogs"   # Fastlane supply's layout
HUAWEI_NOTES_DIR="android/fastlane/metadata/huawei/ar"               # read by the Huawei plugin
# The hooks and their tools come from the main worktree, where the shim found this script
# (docs/CONTRIBUTING.md), so a branch without them (`pages`) pushes through the same hook.
HOOKS="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
# RELEASED_TAG and SCREENSHOTS_DIR, shared with release-to-otakit.sh.
source "$HOOKS/scripts/release-settings.sh"
# The records of what users last received (released_fingerprint, mark_released, push_released_tags,
# use_store, native_fingerprint, store_fingerprint, store_differs, stores_due).
source "$HOOKS/scripts/pending-release.sh"
source "$HOOKS/scripts/release-records.sh"

# The y/N questions: confirm "<question>" (one key: y, Y or «غ»; scripts/prompt.sh).
source "$HOOKS/scripts/prompt.sh"

# stdin: one line per pushed ref, "<local ref> <local sha> <remote ref> <remote sha>"; the
# whole pushed range is diffed, so every changed file of every commit counts. Only the line that
# updates the remote's `vite` is read, wherever it sits and whatever is pushed to it (`vite`, another
# branch, a commit: `git push origin <anything>:vite`): a push of `vite` with a tag is judged by `vite`,
# never by the tag.
LOCAL_REF=""
REMOTE_SHA=""
LOCAL_SHA=""
while read -r local_ref local_sha remote_ref remote_sha; do
  # A deleted ref (an all-zero local sha) has nothing to check, build or release.
  [[ $local_sha =~ ^0+$ ]] && continue
  [ "$remote_ref" = "refs/heads/vite" ] || continue
  LOCAL_REF="$local_ref"
  LOCAL_SHA="$local_sha"
  REMOTE_SHA="$remote_sha"
done

# Nothing for the remote's `vite` in this push (another branch, a tag, deletions only): let it through
# untouched, before any fetch, test or build (the released/ tags' own push comes through here).
if [ -z "$LOCAL_SHA" ]; then
  exit 0
fi

BRANCH="vite (from ${LOCAL_REF:-$LOCAL_SHA})"

# The commit the changed-file list was taken from (empty when it isn't one: a new branch).
DIFF_BASE=""

# The remote SHA can't be resolved (a new branch, or a lookup git can't do here — under
# set -e a failing `git diff` would kill the push): fall back instead of failing.
if [ -z "$REMOTE_SHA" ] || [[ "$REMOTE_SHA" =~ ^0+$ ]] || ! git cat-file -e "$REMOTE_SHA^{commit}" 2>/dev/null; then
  echo "→ Remote SHA unresolvable (a new branch, or a git-internal lookup"
  echo "  issue) — falling back to a safe default instead of failing the"
  echo "  push (which default is printed just below)."
  # Diagnostic: this has fired on plain pushes to tracked branches; show the real values.
  echo "  (diagnostic — local_ref='$LOCAL_REF' local_sha='$LOCAL_SHA'"
  echo "   remote_sha='$REMOTE_SHA')"
  echo "  Treating every tracked file as changed (diff against an empty"
  echo "  tree) — each step below runs or prompts as for a full change;"
  echo "  every prompt can still be declined."
  CHANGED_FILES=$(git diff --name-only "$(git hash-object -t tree /dev/null)" "$LOCAL_SHA")
else
  CHANGED_FILES=$(git diff --name-only "$REMOTE_SHA" "$LOCAL_SHA")
  DIFF_BASE="$REMOTE_SHA"
fi

echo
echo "→ Branch: $BRANCH"
echo "→ Checking what changed in this push..."

# Xcode Cloud's ci_scripts must stay executable (ARCHITECTURE.md §7). pre-commit is the primary fix (it
# can fold the change into the commit); this catches a bit lost without a new commit.
source "$HOOKS/scripts/fix-ci-scripts-exec-bit.sh"
if fix_ci_scripts_exec_bit; then
  if git diff --quiet HEAD -- ios/App/ci_scripts/; then
    echo "  Restored here; the pushed commit already has it."
  else
    echo "  Commit this mode change, then push again: this push stops below until it is committed."
  fi
fi

# Store submission, shared by the native path and the OTA-failure fallback (one decision in one place),
# to the stores named (google, huawei; in that order). Re-syncs with `env -u OTA_CHANNEL` so neither
# a stale sync nor the calling shell can ship a development channel, then verifies the compiled config
# has no channel key (ARCHITECTURE.md §7) — a key there aborts the submission (and the push).
submit_to_stores() {   # <store>…
  local store
  echo "→ Syncing native assets (guaranteed-clean OTA channel)..."
  env -u OTA_CHANNEL npx cap sync android
  if grep -q '"channel"' android/app/src/main/assets/capacitor.config.json; then
    echo "✗ ABORT: compiled capacitor.config.json contains a channel key —"
    echo "  this submission would ship targeting a non-production OTA"
    echo "  channel. Investigate before submitting (see ARCHITECTURE.md §7)."
    return 1
  fi

  # What's-new text saved by pre-commit with the version; optional (the OTA-failure fallback
  # has none — each store then keeps its current notes). ARCHITECTURE.md §6, §7.
  if [ -n "$STATE_FILE" ] && [ -f "$STATE_FILE" ]; then
    local whats_new
    whats_new=$(node -p "try { require('$STATE_FILE').whatsNew || '' } catch { '' }" 2>/dev/null || echo "")
    if [ -n "$whats_new" ]; then
      for store in "$@"; do
        use_store "$store"
        echo "→ Writing release notes for $STORE_NAME..."
        case "$store" in
          google)
            # Google Play (supply): the file-based changelog; "ar" = generic Arabic; default.txt,
            # since version codes (yyyyDDDHH) never repeat.
            mkdir -p "$GOOGLE_NOTES_DIR"
            printf '%s' "$whats_new" > "$GOOGLE_NOTES_DIR/default.txt"
            ;;
          huawei)
            # Huawei: huawei_appgallery_connect_update_app_localization reads this folder (ARCHITECTURE.md §7).
            mkdir -p "$HUAWEI_NOTES_DIR"
            printf '%s' "$whats_new" > "$HUAWEI_NOTES_DIR/release_notes"
            ;;
        esac
      done
    fi
  fi

  # Each store is recorded right after its own lane succeeds, so when a later one fails (which ends
  # the push) the next push submits only to the stores still without this build.
  for store in "$@"; do
    use_store "$store"
    echo "→ Submitting to $STORE_NAME..."
    if ! (cd android && fastlane "$STORE_LANE"); then
      echo "✗ $STORE_NAME submission failed — push stopped. A store already submitted above"
      echo "  is recorded: the next push submits only to the stores still without this build."
      exit 1
    fi
    echo "✓ Submitted to $STORE_NAME."
    if [ -n "$STORE_FP" ]; then
      mark_released "$STORE_RECORD" "$STORE_FP"
    else
      echo "  ⚠ No fingerprint of this build to record — the next push asks the store question again."
    fi
  done
}

# After a real submission: PATCH i360dbc's Version in Baserow from the release state file,
# with the write-capable BASEROW_WRITE_KEY (never VITE_-prefixed: it would ship in the
# bundle; docs/CONTRIBUTING.md). Never aborts the push: a failure prints the value for manual entry.
update_baserow_version() {
  local baserow_version_string
  baserow_version_string=$(node -p "require('$STATE_FILE').baserowVersionString")

  if [ -z "$BASEROW_WRITE_KEY" ] || [ -z "$BASEROW_I360DBC_ROW_ID" ]; then
    echo "⚠ BASEROW_WRITE_KEY or BASEROW_I360DBC_ROW_ID not set in .env —"
    echo "  skipping the automatic Baserow update. Update i360dbc's Version"
    echo "  field manually to:"
    echo "    $baserow_version_string"
    return 0
  fi

  echo "→ Updating i360dbc's Version field in Baserow..."
  # JSON built by node (JSON.stringify), never by hand: the string is free text.
  local payload
  payload=$(node -e 'console.log(JSON.stringify({ Version: process.argv[1] }))' "$baserow_version_string")
  local http_code
  http_code=$(curl -s -o /dev/null -w '%{http_code}' -X PATCH \
    "https://api.baserow.io/api/database/rows/table/${VITE_BASEROW_TABLE_RESOURCES}/${BASEROW_I360DBC_ROW_ID}/?user_field_names=true" \
    -H "Authorization: Token ${BASEROW_WRITE_KEY}" \
    -H "Content-Type: application/json" \
    -d "$payload")

  if [ "$http_code" = "200" ]; then
    echo "✓ Baserow Version field updated: $baserow_version_string"
  else
    echo "⚠ Baserow update failed (HTTP $http_code). Update manually:"
    echo "    $baserow_version_string"
  fi
}

# NATIVE_PATTERN, shared with pre-commit-hook.sh (scripts/native-pattern.sh).
source "$HOOKS/scripts/native-pattern.sh"
IS_NATIVE=false
if echo "$CHANGED_FILES" | grep -qE "$NATIVE_PATTERN"; then
  IS_NATIVE=true
fi

# --- What users last received: the released/<target> tags (ARCHITECTURE.md §7, What users have;
# scripts/release-records.sh). Each holds the fingerprint of that target's last release and points at its
# commit; a release moves it, a declined or failed one doesn't, so the next push offers it again.
# Fetched first (best-effort), pushed once git's own push has finished (push_released_tags, on exit).
git fetch -q origin "+refs/tags/$RELEASED_TAG/*:refs/tags/$RELEASED_TAG/*" 2>/dev/null \
  || echo "  (Could not fetch the $RELEASED_TAG/ tags — using this clone's copies.)"
TAGS_TO_PUSH=()
# On every exit, a stop included: a tag moved before a later step stopped the push still records a
# release, which the next push's fetch would otherwise overwrite and offer again.
trap push_released_tags EXIT
NATIVE_FP=""
if ! NATIVE_FP=$(native_fingerprint); then
  echo "✗ The native files' fingerprint couldn't be made — push stopped: nothing was pushed."
  exit 1
fi

# --- The guards' allow-lists (ARCHITECTURE.md §7, The hooks in detail): checked from the last commit a
# push of this clone checked (refs/i360/allow-lists-checked, moved once the checks below pass), not only from
# the remote's tip, so a commit that reached `vite` another way (made on GitHub, then pulled) is checked
# too; without that ref (a fresh clone), the whole history, with both sides' tests. Its changed files also
# decide which side's tests run (TEST_FILES), since the tests record the lists the inventory is compared with.
ALLOW_LISTS_REF="refs/i360/allow-lists-checked"
TEST_FILES="$CHANGED_FILES"
if ALLOW_CHECKED=$(git rev-parse -q --verify "$ALLOW_LISTS_REF^{commit}" 2>/dev/null); then
  ALLOW_START=$(git merge-base "$ALLOW_CHECKED" "$LOCAL_SHA" 2>/dev/null || echo "--root")
else
  ALLOW_START="--root"
fi
if [ "$ALLOW_START" = "--root" ]; then
  TEST_FILES=$(printf '%s\nhub/\nsrc/\n' "$CHANGED_FILES")
elif [ "$ALLOW_START" != "$DIFF_BASE" ]; then
  TEST_FILES=$(printf '%s\n%s\n' "$CHANGED_FILES" "$(git diff --name-only "$ALLOW_START" "$LOCAL_SHA")")
fi
# The tests write the lists they declare here (hub/test/helpers.js exceptions()).
ALLOW_LISTS_DIR=$(mktemp -d)
HUB_TESTED=false
APP_TESTED=false
# The tests, the build and the store builds run on the files in this checkout, so they must be the
# pushed commit's: that commit checked out, and nothing changed or untracked anywhere git doesn't
# ignore. Otherwise what was tested, compared with the inventory and released isn't what is pushed.
if [ "$(git rev-parse HEAD)" != "$LOCAL_SHA" ] || ! git diff --quiet HEAD \
  || [ -n "$(git ls-files --others --exclude-standard)" ]; then
  git status --short | sed 's/^/    /'
  echo "✗ This checkout isn't the pushed commit (another commit checked out, or the changes above): the tests,"
  echo "  the build and the allow-lists they record would check other files than those pushed — push stopped:"
  echo "  nothing was pushed. Commit or stash them (untracked ones too), check out what you push, and push again."
  exit 1
fi

# --- Hub tests (ARCHITECTURE.md §7): when hub/ changes, or one of the app's files its guards read
# (src/, tailwind.config.ts, the root package.json / lock), a built page (public/), or scripts/ (its tests run the hooks and
# the release records) — `npm test` in hub/ —
# ESLint, then the tests (Reader, CSE, Daily Reflection, book format, search, indexer,
# theme, Hijri, built pages parse, and the shared-look guards over the app). A failure stops the push.
# `npm ci` first if hub/node_modules is missing or hub/package-lock.json changed. About 25 s.
if printf '%s\n' "$TEST_FILES" | grep -qE '^(hub/|src/|scripts/|public/(day|md|cse)/|tailwind\.config\.ts$|package(-lock)?\.json$)'; then
  echo "→ hub/, the app, a built page or scripts/ changed — running the hub's tests..."
  if [ ! -d hub/node_modules ] || printf '%s\n' "$TEST_FILES" | grep -qx 'hub/package-lock.json'; then
    echo "  Installing the hub's packages (cd hub && npm ci)..."
    if ! (cd hub && npm ci --no-audit --no-fund); then
      echo "✗ The hub's packages couldn't be installed — push stopped: nothing was pushed."
      exit 1
    fi
  fi
  HUB_TEST_LOG=$(mktemp)
  if (cd hub && I360_ALLOW_LISTS_RECORD="$ALLOW_LISTS_DIR" npm test --silent) >"$HUB_TEST_LOG" 2>&1; then
    echo "✓ Hub tests passed."
    HUB_TESTED=true
    # The built pages must be what their sources build: the commit hook builds them, but skips that when a
    # commit leaves changes out. The checkout is the pushed commit's (above), so any difference is stale.
    echo "→ Checking the built pages against their sources..."
    if ! (cd hub && npm run build --silent) >"$HUB_TEST_LOG" 2>&1; then
      tail -20 "$HUB_TEST_LOG"
      echo "✗ The hub build failed — push stopped: nothing was pushed, published or released."
      echo "  Full output: $HUB_TEST_LOG   (files it left half-built: git restore hub public docs/adr)"
      rm -rf "$ALLOW_LISTS_DIR"
      exit 1
    fi
    STALE=$(git status --porcelain -- hub public docs/adr)
    if [ -n "$STALE" ]; then
      printf '%s\n' "$STALE" | sed 's/^/    /'
      echo "✗ The files above weren't built from this commit's sources — push stopped: nothing was pushed."
      echo "  They are built now: commit them (git add -A && git commit) and push again."
      rm -rf "$HUB_TEST_LOG" "$ALLOW_LISTS_DIR"
      exit 1
    fi
    echo "✓ The built pages match their sources."
    rm -f "$HUB_TEST_LOG"
  else
    if grep -q '^✖ failing tests:' "$HUB_TEST_LOG"; then
      sed -n '/^✖ failing tests:/,$p' "$HUB_TEST_LOG"   # Node's own list of every failure, at its end
    else
      tail -30 "$HUB_TEST_LOG"   # ESLint's findings (the tests didn't start)
    fi
    echo "✗ Hub tests failed — push stopped: nothing was pushed, published or released."
    echo "  Full output: $HUB_TEST_LOG   (or: cd hub && npm test)"
    exit 1
  fi
fi

# --- App tests (ARCHITECTURE.md §7, §5): when src/, vite.config.ts, eslint.config.js, package*.json,
# tsconfig*.json or the hub files the app reads (hub/src/, hub/theme/: the @i360/… names; hub/scripts/css.js:
# its tests' class lists; hub/eslint.config.js: its lint's helper rules) change
# `npm run lint` then `npm test` (Vitest) — a failure stops the push. `npm ci`
# first if package-lock.json changed or Vitest isn't installed.
if printf '%s\n' "$TEST_FILES" | grep -qE '^(src/|hub/(src|theme)/|hub/scripts/css\.js$|hub/ALLOW-LISTS\.md$|hub/test/helpers\.js$|hub/scripts/list-allow-lists\.js$|hub/eslint\.config\.js$|vite\.config\.ts$|eslint\.config\.js$|package(-lock)?\.json$|tsconfig[^/]*\.json$)'; then
  echo "→ The app (or a hub file it imports) changed — running the app's tests..."
  if [ ! -x node_modules/.bin/vitest ] || printf '%s\n' "$TEST_FILES" | grep -qx 'package-lock.json'; then
    echo "  Installing the app's packages (npm ci)..."
    if ! npm ci --no-audit --no-fund; then
      echo "✗ The app's packages couldn't be installed — push stopped: nothing was pushed."
      exit 1
    fi
  fi
  APP_TEST_LOG=$(mktemp)
  # ESLint first, as the hub's npm test does (its rules guard the shared look and the shared helpers);
  # run here, not in package.json's test script, since a change there is native (the version question).
  if { npm run lint --silent && I360_ALLOW_LISTS_RECORD="$ALLOW_LISTS_DIR" npm test --silent; } >"$APP_TEST_LOG" 2>&1; then
    echo "✓ App lint and tests passed."
    APP_TESTED=true
    rm -f "$APP_TEST_LOG"
  else
    tail -40 "$APP_TEST_LOG"
    echo "✗ App lint or tests failed — push stopped: nothing was pushed, published or released."
    echo "  Full output: $APP_TEST_LOG   (or: npm run lint && npm test)"
    exit 1
  fi
fi

# --- Hub Workers (ARCHITECTURE.md §7): each one in hub/scripts/workers.js whose fingerprint differs
# from its released/<id> tag is checked now — a failing CHECK stops the push — and published
# only through the release question below. Cloudflare values come from .env in a subshell;
# without them the publish is skipped (wrangler would start a browser login).
if [ ! -d hub/node_modules ]; then
  echo "  Installing the hub's packages (cd hub && npm ci)..."
  if ! (cd hub && npm ci --no-audit --no-fund); then
    echo "✗ The hub's packages couldn't be installed — push stopped: nothing was pushed."
    exit 1
  fi
fi

# --- Allow-list entries (ARCHITECTURE.md §7, The hooks in detail). The code's lists, as the tests just
# recorded them, must equal the inventory hub/ALLOW-LISTS.md, for each side whose tests ran (the other side's
# lists didn't change); and every commit from ALLOW_START whose inventory holds lines new against all its
# parents (hub/scripts/allow-list-entries.js) must carry their fingerprint as its `Allow-list-entry:`
# trailer, and a commit with none no trailer — a rebase or a cherry-pick makes commits without the commit
# hooks, and one that changes what is new fails. Otherwise the push stops, naming what differs. Each script's
# exit 1 means differences or unapproved entries (it checks its lines itself); anything else but 0 stops too.
echo "→ Checking the guards' allow-lists..."
for side in hub app; do
  if [ "$side" = hub ] && [ "$HUB_TESTED" != true ]; then continue; fi
  if [ "$side" = app ] && [ "$APP_TESTED" != true ]; then continue; fi
  LIST_STATUS=0
  LIST_LOG=$(node "$HOOKS/hub/scripts/list-allow-lists.js" --check "$side" "$ALLOW_LISTS_DIR" "$LOCAL_SHA" 2>&1) || LIST_STATUS=$?
  if [ "$LIST_STATUS" -ne 0 ]; then
    printf '%s\n' "$LIST_LOG" | sed 's/^/  /'
    rm -rf "$ALLOW_LISTS_DIR"
    if [ "$LIST_STATUS" -eq 1 ]; then
      echo "✗ The $side's allow-lists differ from hub/ALLOW-LISTS.md (above) — push stopped: nothing was pushed,"
      echo "  published or released. Run npm run allow-lists in hub/ and commit it: a new line is the maintainer's"
      echo "  decision (I360_ALLOW_ENTRY=1, docs/CONTRIBUTING.md)."
    else
      echo "✗ The $side's allow-lists couldn't be compared with hub/ALLOW-LISTS.md (above) — push stopped: nothing was pushed."
    fi
    exit 1
  fi
done
rm -rf "$ALLOW_LISTS_DIR"
ENTRY_STATUS=0
ENTRY_LOG=$(node "$HOOKS/hub/scripts/allow-list-entries.js" --push "$ALLOW_START" "$LOCAL_SHA" 2>&1) || ENTRY_STATUS=$?
if [ "$ENTRY_STATUS" -eq 1 ]; then
  printf '%s\n' "$ENTRY_LOG" | sed 's/^/    /'
  echo "✗ New allow-list entries above, in commits without their approval — push stopped: nothing was"
  echo "  pushed, published or released. Fix them, or the maintainer approves each such commit again:"
  echo "  I360_ALLOW_ENTRY=1 git commit --amend --no-edit (git rebase -i, edit, for an older one)."
  exit 1
elif [ "$ENTRY_STATUS" -ne 0 ]; then
  printf '%s\n' "$ENTRY_LOG" | sed 's/^/    /'
  echo "✗ The allow-list check stopped the push (above): nothing was pushed. (Its tools: npm ci in hub/.)"
  exit 1
fi
git update-ref "$ALLOW_LISTS_REF" "$LOCAL_SHA"
echo "✓ The allow-lists match hub/ALLOW-LISTS.md, and every new entry is approved."

# A native change in comments only (hub/scripts/native-cosmetic.js: each native file's two versions
# compared without their comments) is handled as not native: no store question. Any doubt keeps it
# native.
if [ "$IS_NATIVE" = true ] && [ -n "$DIFF_BASE" ]; then
  mapfile -t NATIVE_FILES < <(printf '%s\n' "$CHANGED_FILES" | grep -E "$NATIVE_PATTERN")
  if NATIVE_REAL=$(node hub/scripts/native-cosmetic.js "$DIFF_BASE" "$LOCAL_SHA" "${NATIVE_FILES[@]}" 2>/dev/null); then
    echo "→ Native files changed in comments only — handled as not native (no store question)."
    IS_NATIVE=false
  elif [ -n "$NATIVE_REAL" ]; then
    echo "→ Native change in: $(printf '%s' "$NATIVE_REAL" | tr '\n' ' ')"
  fi
fi

if ! WORKER_ROWS=$(cd hub && node scripts/fingerprint.js workers); then
  echo "✗ The hub Workers' fingerprints couldn't be made — push stopped: nothing was pushed."
  echo "  Try: cd hub && node scripts/fingerprint.js workers"
  exit 1
fi
PENDING_WORKERS=()   # rows of WORKER_ROWS still to publish
while IFS=$'\t' read -r w_id w_label w_host _w_script w_check w_fp; do
  [ -n "$w_id" ] || continue
  if [ "$(released_fingerprint "$w_id")" = "$w_fp" ]; then
    continue
  fi
  echo "→ $w_label ($w_host) differs from what users have — checking it..."
  if ! (cd hub && bash -c "$w_check") </dev/null; then
    echo "✗ $w_label check failed — push stopped: nothing was pushed or published."
    echo "  Fix it, commit, and push again."
    exit 1
  fi
  PENDING_WORKERS+=("$(printf '%s\n' "$WORKER_ROWS" | grep -m1 "^$w_id"$'\t')")
done <<< "$WORKER_ROWS"

publish_worker() {   # <row of WORKER_ROWS>
  local id label host script fp manual
  IFS=$'\t' read -r id label host script _ fp <<< "$1"
  manual="cd hub && set -a && source ../.env && set +a && npm run $script"
  if ! (set -a; [ ! -f .env ] || source .env; set +a; [ -n "${CLOUDFLARE_API_TOKEN:-}" ] && [ -n "${CLOUDFLARE_ACCOUNT_ID:-}" ]); then
    echo "⚠ $label NOT published: CLOUDFLARE_API_TOKEN / CLOUDFLARE_ACCOUNT_ID"
    echo "  missing from .env (the push continues). Add them, then publish by hand:"
    echo "    $manual"
    return 0
  fi
  echo "→ Publishing $label ($host)..."
  if (set -a; [ ! -f .env ] || source .env; set +a; cd hub && npm run "$script"); then
    echo "✓ $label published."
    mark_released "$id" "$fp"
  else
    echo "⚠ $label NOT published (the push continues). Publish by hand:"
    echo "    $manual"
  fi
}

# A build without its settings works for nobody, and nothing later would notice (ARCHITECTURE.md §7).
if ! MISSING_SETTINGS=$(node "$HOOKS/scripts/check-build-settings.mjs" 2>&1); then
  printf '%s\n' "$MISSING_SETTINGS" | sed 's/^/    /'
  echo "✗ The build settings above have no value in .env — push stopped: nothing was pushed or released."
  exit 1
fi

# Build every time, for the fingerprints, the deploys and OTA below: only the build shows what
# users would receive (ARCHITECTURE.md §7). A manual deploy still builds first.
npm run build

# The web (dist/ as built, and firebase.json: its headers and rewrites) and the phones (dist/ without the PWA screenshots, as OTA ships it)
# differ when their fingerprints differ from their released/ tags.
WEB_DIFFERS=false
PHONES_DIFFER=false
if ! WEB_FP=$(cd hub && node scripts/fingerprint.js dir ../dist --config ../firebase.json) \
  || ! PHONES_FP=$(cd hub && node scripts/fingerprint.js dir ../dist --without "$SCREENSHOTS_DIR"); then
  echo "✗ The build's fingerprints couldn't be made — push stopped: nothing was pushed or released."
  exit 1
fi
# What a store build ships, the native files and this bundle: its stores' record (release-records.sh).
STORE_FP=$(store_fingerprint "$NATIVE_FP" "$PHONES_FP")
if [ "$(released_fingerprint web)" != "$WEB_FP" ]; then
  WEB_DIFFERS=true
fi
if [ "$(released_fingerprint phones)" != "$PHONES_FP" ]; then
  PHONES_DIFFER=true
fi

# --- Releasing to users (ARCHITECTURE.md §7). The preview deploys automatically and is a CHECK (a
# failure stops the push). Then ONE question releases everything that differs — the Workers
# first (pages read the theme live), then the web, and, for a change that isn't native, the
# phones by OTA — so nothing users receive drifts apart. A failed release only warns; each is
# attempted on its own. Native changes ask about stores and OTA separately below.
# The preview channel lapses after PREVIEW_EXPIRES without a deploy; the next one recreates it
# (new URL suffix).
OTA_WITH_RELEASE=false
if [ "$IS_NATIVE" = false ] && [ "$PHONES_DIFFER" = true ]; then
  OTA_WITH_RELEASE=true
fi
if [ "$WEB_DIFFERS" = true ] || [ "$OTA_WITH_RELEASE" = true ]; then
  echo "→ Deploying preview channel ($PREVIEW_CHANNEL)..."
  if ! firebase hosting:channel:deploy "$PREVIEW_CHANNEL" --expires "$PREVIEW_EXPIRES"; then
    echo "✗ Preview deploy failed — push stopped: nothing was pushed or released."
    echo "  Usually Firebase sign-in or the network; fix it and push again."
    exit 1
  fi
  echo "✓ Preview channel updated."
fi

APP_HOST=$(cd hub && node scripts/fingerprint.js app-host)
RELEASE_TARGETS=()
for row in "${PENDING_WORKERS[@]}"; do
  IFS=$'\t' read -r _ w_label w_host _ <<< "$row"
  RELEASE_TARGETS+=("$w_label ($w_host)")
done
[ "$WEB_DIFFERS" = false ] || RELEASE_TARGETS+=("web ($APP_HOST)")
[ "$OTA_WITH_RELEASE" = false ] || RELEASE_TARGETS+=("phones (OTA)")

# "a", "a and b", "a, b and c"
join_targets() {
  local n=$# out="" i=0 t
  for t in "$@"; do
    i=$((i + 1))
    if [ $i -eq 1 ]; then out="$t"; elif [ $i -eq "$n" ]; then out="$out and $t"; else out="$out, $t"; fi
  done
  printf '%s' "$out"
}

# Native files no store has yet (a declined store question, or a commit without one): said before every
# release by OTA, since phones on the store's version run this bundle without them (ADR 0078).
if [ "$OTA_WITH_RELEASE" = true ]; then
  warn_waiting_native "$(node -p "require('./package.json').version")" "$LOCAL_SHA"
fi

RELEASE_TO_USERS=false
if [ ${#RELEASE_TARGETS[@]} -eq 0 ]; then
  echo "→ Nothing users receive differs from their last release (comments or spacing only,"
  echo "  or already released) — nothing to release."
elif confirm "Release this build to users — $(join_targets "${RELEASE_TARGETS[@]}")?"; then
  RELEASE_TO_USERS=true
  for row in "${PENDING_WORKERS[@]}"; do
    publish_worker "$row"
  done
  if [ "$WEB_DIFFERS" = true ]; then
    echo "→ Releasing to the web ($APP_HOST)..."
    if firebase deploy --only hosting; then
      echo "✓ Web released."
      mark_released web "$WEB_FP"
    else
      echo "⚠ Web NOT released (the push continues). Release it by hand:"
      echo "    npm run build && firebase deploy --only hosting"
    fi
  fi
else
  echo "  Skipped — users are unchanged; the next push offers the same again. Release later by hand:"
  for row in "${PENDING_WORKERS[@]}"; do
    IFS=$'\t' read -r _ w_label _ w_script _ <<< "$row"
    echo "    $w_label: cd hub && set -a && source ../.env && set +a && npm run $w_script"
  done
  if [ "$WEB_DIFFERS" = true ]; then
    echo "    web:    npm run build && firebase deploy --only hosting"
  fi
  if [ "$OTA_WITH_RELEASE" = true ]; then
    echo "    phones: npm run build && rm -rf dist/$SCREENSHOTS_DIR && set -a && source .env && set +a && bash scripts/release-to-otakit.sh"
  fi
fi

# Screenshots are for the web manifest only (Microsoft Store, ARCHITECTURE.md §7): the web already shipped
# them; the store build and the OTA bundle reuse dist/ without them (this push built dist/).
if [ -d "dist/$SCREENSHOTS_DIR" ]; then
  echo "→ Stripping PWA-only screenshots from dist/ before native sync/OTA..."
  rm -rf "dist/$SCREENSHOTS_DIR"
fi

# otakit and the Baserow update need .env's values exported (Vite's own reading of .env
# exports nothing); only when something below can use them.
if [ "$IS_NATIVE" = true ] || [ "$PHONES_DIFFER" = true ]; then
  if [ -f .env ]; then
    set -a
    # shellcheck source=/dev/null  # git-ignored, so there is nothing to follow
    source .env
    set +a
  fi
  if ! command -v otakit &> /dev/null; then
    echo "  (otakit CLI not found, installing...)"
    npm install -g @otakit/cli@1.4.0   # pinned; change it deliberately
  fi
fi

# One OTA release (scripts/release-to-otakit.sh, which also skips when the phones already have this
# bundle); true when the phones have it. The hook moves released/phones itself.
release_to_phones() {
  if I360_TAGS_BY_HOOK=1 bash scripts/release-to-otakit.sh; then
    mark_released phones "$PHONES_FP"
    return 0
  fi
  return 1
}

if [ "$IS_NATIVE" = false ]; then
  if [ "$PHONES_DIFFER" = false ]; then
    # Nothing to ship (not a failure), so no store fallback is offered.
    echo "→ The phones' bundle doesn't differ from their last release — skipping OTA release."
  elif [ "$RELEASE_TO_USERS" != true ]; then
    # Declined above: phones stay as they are, like the web.
    echo "→ Phones not released (declined above)."
  else
    echo "→ Releasing to phones (OTA)..."

    # A failed OTA only warns (set -e must not end the push) and offers the second route for
    # the same bundle: a store submission.
    if ! release_to_phones; then
      echo "⚠ Phones NOT released by OTA (the push continues)."
      # Only the stores still without this build (native files and bundle): after a partial
      # submission here, a later failed OTA never sends the same build twice.
      stores_due
      if [ ${#STORES_DUE[@]} -eq 0 ]; then
        echo "→ Both stores already have this build — no store question."
      elif confirm "Submit to $(join_targets "${STORE_NAMES[@]}") instead?"; then
        submit_to_stores "${STORES_DUE[@]}"
      else
        echo "  Skipped. Mobile users won't receive this update until OTA or a"
        echo "  store submission succeeds. Release by OTA later by hand:"
        echo "    npm run build && rm -rf dist/$SCREENSHOTS_DIR && set -a && source .env && set +a && bash scripts/release-to-otakit.sh"
      fi
    fi
  fi
else
  echo "→ Native change detected."
  echo "  iOS: start Xcode Cloud's \"iOS Build & Release\" workflow by hand once this is"
  echo "  pushed (ARCHITECTURE.md §7); a build made on the Mac goes to TestFlight only."

  # The release state written by pre-commit: used only if its version still matches
  # package.json (a commit may have been amended or reset); otherwise the manual prompt.
  STATE_FILE="$(git rev-parse --show-toplevel)/.git/i360-pending-release.json"
  HAS_VALID_STATE=false
  if [ -f "$STATE_FILE" ]; then
    if ! STATE_VERSION=$(node -p "try { require('$STATE_FILE').version } catch { '' }" 2>&1); then
      echo "  ⚠ Could not run node to read $STATE_FILE ($STATE_VERSION) —"
      echo "    treating as no saved version, falling back to the fully manual prompt."
      STATE_VERSION=""
    fi
    PKG_VERSION=$(node -p "require('./package.json').version")
    if [ "$STATE_VERSION" = "$PKG_VERSION" ] && [ -n "$STATE_VERSION" ]; then
      HAS_VALID_STATE=true
      echo "  Release version: $STATE_VERSION"
      echo "  Baserow release string: $(node -p "require('$STATE_FILE').baserowVersionString")"
    fi
  fi

  # Prompts read /dev/tty: stdin was the pushed refs, already read (a plain `read` would hit
  # EOF and fail under set -e).
  STORE_SUBMISSION_DECLINED=false
  # Only the stores still without this build: one already submitted (a push rejected or stopped after
  # its submission, then pushed again) never gets the same build twice.
  stores_due
  if [ ${#STORES_DUE[@]} -eq 0 ]; then
    echo "→ Both stores already have this build — no store question."
  elif confirm "Submit to $(join_targets "${STORE_NAMES[@]}")?"; then
    submit_to_stores "${STORES_DUE[@]}"
    if [ "$HAS_VALID_STATE" = true ]; then
      update_baserow_version
      rm -f "$STATE_FILE"
    fi
  else
    STORE_SUBMISSION_DECLINED=true
    echo "  Skipped. Run manually when ready (build + clean sync first —"
    echo "  see submit_to_stores above for why the sync matters):"
    echo "    npm run build && rm -rf dist/$SCREENSHOTS_DIR && env -u OTA_CHANNEL npx cap sync android"
    echo "    cd android && $STORE_LANES"
    if [ "$HAS_VALID_STATE" = true ]; then
      echo "  The chosen version is kept. This question comes back with the next push that"
      echo "  changes a native file; until then every release by OTA names what still waits."
    fi
  fi

  # OTA is its own question, never tied to the store answer (OTA reaches users without store
  # review), and only when the phones' bundle differs from their last release.
  if [ "$PHONES_DIFFER" = false ]; then
    echo "→ The phones' bundle doesn't differ from their last release — skipping OTA release."
  else
    # Warn when the stores were declined: JS that relies on a native change must not reach
    # phones still on the old binary (ARCHITECTURE.md §6).
    if [ "$STORE_SUBMISSION_DECLINED" = true ]; then
      echo "  ⚠ Store submission was declined above, but this push also"
      echo "    changes web-bundle-relevant files. If any of those changes"
      echo "    assume a native-side value that hasn't actually reached"
      echo "    real devices yet, releasing this bundle via OTA now could"
      echo "    break the app for anyone still on the older native binary."
    fi
    if confirm "Release current bundle to OtaKit?"; then
      echo "→ Releasing current bundle to OtaKit (runtimeVersion-tagged)..."
      # A failed OTA must not end the push under set -e.
      release_to_phones || true
    else
      echo "  Skipped. Run manually when ready:"
      echo "    set -a && source .env && set +a && bash scripts/release-to-otakit.sh"
    fi
  fi
fi

echo
exit 0
