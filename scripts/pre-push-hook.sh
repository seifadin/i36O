#!/usr/bin/env bash
# scripts/pre-push-hook.sh — runs on every `git push` (installed once per clone as a shim,
# ARCHITECTURE.md §9). Only `vite` does anything; other branches push untouched.
# In order:
#   1. hub tests (hub/) and app tests (src/ and the app's config), when this push changes them —
#      a failure stops the push
#   2. the hub Workers (hub/scripts/workers.js) whose fingerprint differs from what users have:
#      their checks — a failure stops the push
#   3. build, preview deploy (a check), then ONE question releasing everything that differs from
#      users' last release — the Workers, the web and, for a change that isn't native, the phones
#      by OTA; nothing differing (a comment-only change), no question (ARCHITECTURE.md §9)
#   4. native changes (more than comments: hub/scripts/native-cosmetic.js): their own store and
#      OTA questions; a plain push never submits to a store
# Rule: automatic for what nobody sees, asked for what users see; checks stop the push,
# releases only warn. Runs here rather than in CI (ARCHITECTURE.md §9).

set -e

# Fixed settings, named once.
PREVIEW_CHANNEL="pwa-test"                   # the Firebase preview channel
PREVIEW_EXPIRES="30d"                        # its lifetime (Firebase's maximum)
SCREENSHOTS_DIR="assets/screenshots"         # in dist/: for the web manifest only
FASTLANE_GOOGLE_LANE="deploy_google"
FASTLANE_HUAWEI_LANE="deploy_huawei"
GOOGLE_NOTES_DIR="android/fastlane/metadata/android/ar/changelogs"   # Fastlane supply's layout
HUAWEI_NOTES_DIR="android/fastlane/metadata/huawei/ar"               # read by the Huawei plugin
RELEASED_TAG="released"                      # released/<target>: what users last received

# The y/N questions: confirm "<question>" (one key: y, Y or «غ»; scripts/prompt.sh).
source "$(git rev-parse --show-toplevel)/scripts/prompt.sh"

# stdin: one line per pushed ref, "<local ref> <local sha> <remote ref> <remote sha>"; the
# whole pushed range is diffed, so every changed file of every commit counts.
LOCAL_REF=""
REMOTE_SHA=""
LOCAL_SHA=""
while read -r local_ref local_sha _remote_ref remote_sha; do
  LOCAL_REF="$local_ref"
  LOCAL_SHA="$local_sha"
  REMOTE_SHA="$remote_sha"
done

BRANCH="${LOCAL_REF#refs/heads/}"

# True only when the changed-file list is UNKNOWN (not merely empty): an empty list skips
# the deploy, an unknown one must not.
DIFF_UNKNOWN=false
# The commit the changed-file list was taken from (empty when it isn't one: a new branch, unknown).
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
  # An empty LOCAL_SHA can't be diffed either: the list is UNKNOWN — the build and preview
  # still run, but native submission and OTA are left to the developer (manual commands
  # printed at the end).
  if [ -z "$LOCAL_SHA" ]; then
    echo "  ⚠ local_sha itself came back empty — skipping the diff"
    echo "    entirely rather than risk the same crash from the other"
    echo "    side. Changed files are UNKNOWN: the build and preview"
    echo "    deploy still run, but native submission and OTA release"
    echo "    are NOT attempted automatically (manual commands at the end)."
    CHANGED_FILES=""
    DIFF_UNKNOWN=true
  else
    echo "  Treating every tracked file as changed (diff against an empty"
    echo "  tree) — each step below runs or prompts as for a full change;"
    echo "  every prompt can still be declined."
    CHANGED_FILES=$(git diff --name-only "$(git hash-object -t tree /dev/null)" "$LOCAL_SHA")
  fi
else
  CHANGED_FILES=$(git diff --name-only "$REMOTE_SHA" "$LOCAL_SHA")
  DIFF_BASE="$REMOTE_SHA"
fi

echo
echo "→ Branch: $BRANCH"
echo "→ Checking what changed in this push..."

# Xcode Cloud's ci_scripts must stay executable (ARCHITECTURE.md §9). pre-commit is the primary fix (it
# can fold the change into the commit); this catches a bit lost without a new commit.
source "$(git rev-parse --show-toplevel)/scripts/fix-ci-scripts-exec-bit.sh"
if fix_ci_scripts_exec_bit; then
  echo "  Commit this mode change and include it in a follow-up push."
fi

# Store submission, shared by the native path and the OTA-failure fallback (one decision in one place).
# Re-syncs with `env -u OTA_CHANNEL` so neither a stale sync nor the calling shell can ship a
# development channel, then verifies the compiled config has no channel key (ARCHITECTURE.md §9) — a
# key there aborts the submission (and the push).
submit_to_stores() {
  echo "→ Syncing native assets (guaranteed-clean OTA channel)..."
  env -u OTA_CHANNEL npx cap sync android
  if grep -q '"channel"' android/app/src/main/assets/capacitor.config.json; then
    echo "✗ ABORT: compiled capacitor.config.json contains a channel key —"
    echo "  this submission would ship targeting a non-production OTA"
    echo "  channel. Investigate before submitting (see ARCHITECTURE.md §9)."
    return 1
  fi

  # What's-new text saved by pre-commit with the version; optional (the OTA-failure fallback
  # has none — each store then keeps its current notes). ARCHITECTURE.md §10, §9.
  if [ -n "$STATE_FILE" ] && [ -f "$STATE_FILE" ]; then
    local whats_new
    whats_new=$(node -p "try { require('$STATE_FILE').whatsNew || '' } catch { '' }" 2>/dev/null || echo "")
    if [ -n "$whats_new" ]; then
      echo "→ Writing release notes for both stores..."
      # Google Play (supply): the file-based changelog; "ar" = generic Arabic; default.txt,
      # since version codes (yyyyDDDHH) never repeat.
      mkdir -p "$GOOGLE_NOTES_DIR"
      printf '%s' "$whats_new" > "$GOOGLE_NOTES_DIR/default.txt"

      # Huawei: huawei_appgallery_connect_update_app_localization reads this folder (ARCHITECTURE.md §9).
      mkdir -p "$HUAWEI_NOTES_DIR"
      printf '%s' "$whats_new" > "$HUAWEI_NOTES_DIR/release_notes"
    fi
  fi

  echo "→ Submitting to both stores..."
  (cd android && fastlane "$FASTLANE_GOOGLE_LANE" && fastlane "$FASTLANE_HUAWEI_LANE")
  echo "✓ Submitted to Google Play and Huawei AppGallery."
}

# After a real submission: PATCH i360dbc's Version in Baserow from the release state file,
# with the write-capable BASEROW_WRITE_KEY (never VITE_-prefixed: it would ship in the
# bundle; README.md). Never aborts the push: a failure prints the value for manual entry.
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
source "$(git rev-parse --show-toplevel)/scripts/native-pattern.sh"
IS_NATIVE=false
if echo "$CHANGED_FILES" | grep -qE "$NATIVE_PATTERN"; then
  IS_NATIVE=true
fi

# --- Only vite goes further (the one permanent branch; MS5 is the AppGyver archive). ---
if [ "$BRANCH" != "vite" ]; then
  echo
  exit 0
fi

# --- What users last received: the released/<target> tags (ARCHITECTURE.md §9). Each holds the
# fingerprint (hub/scripts/fingerprint.js) of the last release of that target and points at its
# commit; a release moves it, a declined or failed one doesn't, so the next push offers it again.
# Fetched first (best-effort), pushed once git's own push has finished (push_released_tags).
git fetch -q origin "+refs/tags/$RELEASED_TAG/*:refs/tags/$RELEASED_TAG/*" 2>/dev/null \
  || echo "  (Could not fetch the $RELEASED_TAG/ tags — using this clone's copies.)"
released_fingerprint() { git for-each-ref --format='%(contents:subject)' "refs/tags/$RELEASED_TAG/$1"; }
released_commit() { git rev-parse -q --verify "refs/tags/$RELEASED_TAG/$1^{commit}" 2>/dev/null || true; }
TAGS_TO_PUSH=()
mark_released() {   # <target> <fingerprint>
  if git tag -f -a "$RELEASED_TAG/$1" -m "$2" "${LOCAL_SHA:-HEAD}" >/dev/null 2>&1; then
    TAGS_TO_PUSH+=("refs/tags/$RELEASED_TAG/$1")
  else
    echo "  ⚠ Could not move the $RELEASED_TAG/$1 tag — the next push will offer it again."
  fi
}
# Pushing from inside git's own push races it, so the tags go once it has exited — detached,
# --no-verify (a tag needs no hook). If the shell closes first, a later release re-tags.
push_released_tags() {
  [ ${#TAGS_TO_PUSH[@]} -gt 0 ] || return 0
  # shellcheck disable=SC2016  # $0 and $@ expand in the inner shell, on purpose
  nohup bash -c 'while kill -0 "$0" 2>/dev/null; do sleep 1; done
    git push --no-verify --force origin "$@"' "$PPID" "${TAGS_TO_PUSH[@]}" >/dev/null 2>&1 </dev/null &
  echo "  (The ${TAGS_TO_PUSH[*]#refs/tags/} tag(s) will be pushed once this push has finished.)"
}

# Files changed since a target's last release (its tag's commit), added to this push's own
# list; with no tag, or a commit git can't diff, the target counts as changed ("UNKNOWN").
changed_since_release() {   # <target>
  local base
  base=$(released_commit "$1")
  if [ -z "$base" ] || [ -z "$LOCAL_SHA" ] || ! git diff --name-only "$base" "$LOCAL_SHA" 2>/dev/null; then
    echo "UNKNOWN"
  fi
}

# Could the web or the phones' bundle differ from what users have? Exclusion lists shared with
# release-to-otakit.sh (scripts/ota-relevant-pattern.sh); any_file_outside() is called inside
# `if`, as a bare exit 1 would trip set -e. A hint for whether to build: the fingerprints decide.
source "$(git rev-parse --show-toplevel)/scripts/ota-relevant-pattern.sh"
WEB_SINCE=$(changed_since_release web)
PHONES_SINCE=$(changed_since_release phones)
DEPLOY_NEEDED=false
if [ "$DIFF_UNKNOWN" = true ] || [ "$WEB_SINCE" = "UNKNOWN" ] \
  || any_file_outside "$HOSTING_UNAFFECTED_PATTERN" "$CHANGED_FILES"$'\n'"$WEB_SINCE"; then
  DEPLOY_NEEDED=true
fi
OTA_RELEVANT=false
if [ "$PHONES_SINCE" = "UNKNOWN" ] || any_file_outside "$OTA_UNAFFECTED_PATTERN" "$CHANGED_FILES"$'\n'"$PHONES_SINCE"; then
  OTA_RELEVANT=true
fi

# --- Hub tests (ARCHITECTURE.md §9): when hub/ changes (or the list is unknown), `npm test` in hub/ —
# ESLint, then the tests (Reader, CSE, Daily Reflection, book format, search, indexer,
# theme, Hijri, built pages parse). A failure stops the push. `npm ci` first if
# hub/node_modules is missing or hub/package-lock.json changed. About 25 s.
if [ "$DIFF_UNKNOWN" = true ] || printf '%s\n' "$CHANGED_FILES" | grep -q '^hub/'; then
  echo "→ hub/ changed — running the hub's tests..."
  if [ ! -d hub/node_modules ] || printf '%s\n' "$CHANGED_FILES" | grep -qx 'hub/package-lock.json'; then
    echo "  Installing the hub's packages (cd hub && npm ci)..."
    if ! (cd hub && npm ci --no-audit --no-fund); then
      echo "✗ The hub's packages couldn't be installed — push stopped: nothing was pushed."
      exit 1
    fi
  fi
  HUB_TEST_LOG=$(mktemp)
  if (cd hub && npm test --silent) >"$HUB_TEST_LOG" 2>&1; then
    echo "✓ Hub tests passed."
    rm -f "$HUB_TEST_LOG"
  else
    if grep -q '^not ok' "$HUB_TEST_LOG"; then
      grep -E -A6 '^not ok' "$HUB_TEST_LOG" | head -30
    else
      tail -30 "$HUB_TEST_LOG"   # ESLint's findings (the tests didn't start)
    fi
    echo "✗ Hub tests failed — push stopped: nothing was pushed, published or released."
    echo "  Full output: $HUB_TEST_LOG   (or: cd hub && npm test)"
    exit 1
  fi
fi

# --- App tests (ARCHITECTURE.md §9, §2): when src/, vite.config.ts, package*.json or tsconfig*.json
# change (or the list is unknown), `npm test` (Vitest) — a failure stops the push. `npm ci`
# first if package-lock.json changed or Vitest isn't installed.
if [ "$DIFF_UNKNOWN" = true ] || printf '%s\n' "$CHANGED_FILES" | grep -qE '^(src/|vite\.config\.ts$|package(-lock)?\.json$|tsconfig[^/]*\.json$)'; then
  echo "→ App code changed — running the app's tests..."
  if [ ! -x node_modules/.bin/vitest ] || printf '%s\n' "$CHANGED_FILES" | grep -qx 'package-lock.json'; then
    echo "  Installing the app's packages (npm ci)..."
    if ! npm ci --no-audit --no-fund; then
      echo "✗ The app's packages couldn't be installed — push stopped: nothing was pushed."
      exit 1
    fi
  fi
  APP_TEST_LOG=$(mktemp)
  if npm test --silent >"$APP_TEST_LOG" 2>&1; then
    echo "✓ App tests passed."
    rm -f "$APP_TEST_LOG"
  else
    tail -40 "$APP_TEST_LOG"
    echo "✗ App tests failed — push stopped: nothing was pushed, published or released."
    echo "  Full output: $APP_TEST_LOG   (or: npm test)"
    exit 1
  fi
fi

# --- Hub Workers (ARCHITECTURE.md §9): each one in hub/scripts/workers.js whose fingerprint differs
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

# Build once, for the fingerprints, the deploys and OTA below — when the web or the phones'
# bundle may differ, or native (the store path needs dist/). A manual deploy still builds first
# (ARCHITECTURE.md §9).
BUILT=false
if [ "$DEPLOY_NEEDED" = true ] || [ "$OTA_RELEVANT" = true ] || [ "$IS_NATIVE" = true ]; then
  npm run build
  BUILT=true
else
  echo "→ No hosting-relevant files changed since the last web release — skipping build and deploy."
fi

# The web (dist/ as built) and the phones (dist/ without the PWA screenshots, as OTA ships it)
# differ when their fingerprints differ from their released/ tags. Phones: only with a known
# list of changes (otherwise the manual commands at the end).
WEB_DIFFERS=false
PHONES_DIFFER=false
if [ "$BUILT" = true ]; then
  if ! WEB_FP=$(cd hub && node scripts/fingerprint.js dir ../dist) \
    || ! PHONES_FP=$(cd hub && node scripts/fingerprint.js dir ../dist --without "$SCREENSHOTS_DIR"); then
    echo "✗ The build's fingerprints couldn't be made — push stopped: nothing was pushed or released."
    exit 1
  fi
  if [ "$DEPLOY_NEEDED" = true ] && [ "$(released_fingerprint web)" != "$WEB_FP" ]; then
    WEB_DIFFERS=true
  fi
  if [ "$OTA_RELEVANT" = true ] && [ "$DIFF_UNKNOWN" = false ] && [ "$(released_fingerprint phones)" != "$PHONES_FP" ]; then
    PHONES_DIFFER=true
  fi
fi

# --- Releasing to users (ARCHITECTURE.md §9). The preview deploys automatically and is a CHECK (a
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

# Screenshots are for the web manifest only (Microsoft Store, ARCHITECTURE.md §9): the web already shipped
# them; the store build and the OTA bundle reuse dist/ without them. Only when this push
# built dist/ — never touch a dist/ built by hand.
if [ "$BUILT" = true ] && [ -d "dist/$SCREENSHOTS_DIR" ]; then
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

# One OTA release (scripts/release-to-otakit.sh, which also skips when nothing changed since its
# own last-ota-release tag); true when the phones have this bundle.
release_to_phones() {
  if I360_DEFER_TAG_PUSH_UNTIL_PID=$PPID bash scripts/release-to-otakit.sh; then
    mark_released phones "$PHONES_FP"
    return 0
  fi
  return 1
}

if [ "$IS_NATIVE" = false ]; then
  if [ "$DIFF_UNKNOWN" = true ]; then
    # Unknown list: no automatic release; the manual commands instead.
    echo "→ Changed files unknown — native submission and OTA release were not"
    echo "  attempted automatically. If this push needs them, run manually:"
    echo "    npm run build && rm -rf dist/$SCREENSHOTS_DIR && env -u OTA_CHANNEL npx cap sync android"
    echo "    cd android && fastlane $FASTLANE_GOOGLE_LANE && fastlane $FASTLANE_HUAWEI_LANE"
    echo "    set -a && source .env && set +a && bash scripts/release-to-otakit.sh"
  elif [ "$PHONES_DIFFER" = false ]; then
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
      if confirm "Submit to stores instead (Google Play + Huawei AppGallery)?"; then
        submit_to_stores
      else
        echo "  Skipped. Mobile users won't receive this update until OTA or a"
        echo "  store submission succeeds. Release by OTA later by hand:"
        echo "    npm run build && rm -rf dist/$SCREENSHOTS_DIR && set -a && source .env && set +a && bash scripts/release-to-otakit.sh"
      fi
    fi
  fi
else
  echo "→ Native change detected."
  echo "  iOS: build & submit manually from the Mac VM — this Codespace"
  echo "  (Linux) can never run Xcode/xcodebuild, so iOS is never part of"
  echo "  this automated flow, regardless of what changed."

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
  if confirm "Submit to Google Play + Huawei AppGallery?"; then
    submit_to_stores
    if [ "$HAS_VALID_STATE" = true ]; then
      update_baserow_version
      rm -f "$STATE_FILE"
    fi
  else
    STORE_SUBMISSION_DECLINED=true
    echo "  Skipped. Run manually when ready (build + clean sync first —"
    echo "  see submit_to_stores above for why the sync matters):"
    echo "    npm run build && rm -rf dist/$SCREENSHOTS_DIR && env -u OTA_CHANNEL npx cap sync android"
    echo "    cd android && fastlane $FASTLANE_GOOGLE_LANE && fastlane $FASTLANE_HUAWEI_LANE"
    if [ "$HAS_VALID_STATE" = true ]; then
      echo "  The pending release state is preserved — this prompt will show"
      echo "  the same version and Baserow string again on a later push."
    fi
  fi

  # OTA is its own question, never tied to the store answer (OTA reaches users without store
  # review), and only when the phones' bundle differs from their last release.
  if [ "$PHONES_DIFFER" = false ]; then
    echo "→ The phones' bundle doesn't differ from their last release — skipping OTA release."
  else
    # Warn when the stores were declined: JS that relies on a native change must not reach
    # phones still on the old binary (ARCHITECTURE.md §10).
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

push_released_tags
echo
exit 0
