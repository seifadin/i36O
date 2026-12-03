#!/usr/bin/env bash
# The one OTA release path, shared by its three callers: pre-push-hook.sh, ios/fastlane/Fastfile
# (deploy_apple) and ios/App/ci_scripts/ci_post_xcodebuild.sh (ARCHITECTURE.md §9, one decision in one place).
# Run from the repo root (dist/, package.json, capacitor.config.ts): each caller cd's there.
# No set -e at the top: its job is to survive a failure and retry once.
# Exit code: 0 on success or when skipped because the phones already have this bundle (callers
# treat both as "done"), 1 on failure after the retry; it never aborts a caller itself.
set +e
# Skips when the phones already have this bundle: dist/'s fingerprint (without the PWA screenshots,
# as OTA ships it) equals the one in released/<phones>, the record the push hook keeps
# (ARCHITECTURE.md §9). Here, not in each caller, so all three are covered. ⚠️ A fingerprint or
# tag that can't be read releases rather than skips.
REPO_ROOT="$(git rev-parse --show-toplevel)"
source "$REPO_ROOT/scripts/release-settings.sh"
PHONES_TAG="$RELEASED_TAG/phones"
git fetch -q origin "+refs/tags/$PHONES_TAG:refs/tags/$PHONES_TAG" >/dev/null 2>&1
RELEASED_FP=$(git for-each-ref --format='%(contents:subject)' "refs/tags/$PHONES_TAG" 2>/dev/null)
if ! PHONES_FP=$(cd "$REPO_ROOT/hub" && node scripts/fingerprint.js dir ../dist --without "$SCREENSHOTS_DIR" 2>&1); then
  echo "  ⚠ Could not fingerprint dist/ ($(printf '%s\n' "$PHONES_FP" | grep -m1 -i 'error' || printf '%s' "${PHONES_FP%%$'\n'*}"))"
  echo "    — proceeding with the release rather than risk silently skipping"
  echo "    one that's genuinely needed."
  PHONES_FP=""
elif [ -z "$RELEASED_FP" ]; then
  echo "→ No $PHONES_TAG tag found (or unreachable from here) — releasing."
elif [ "$PHONES_FP" = "$RELEASED_FP" ]; then
  echo "→ The phones already have this bundle ($PHONES_TAG) — skipping."
  exit 0
fi

unset OTA_CHANNEL
otakit upload --release
STATUS=$?
if [ $STATUS -ne 0 ]; then
  echo "  (OtaKit release failed, retrying once...)"
  sleep 3
  unset OTA_CHANNEL
  otakit upload --release
  STATUS=$?
fi
set -e

if [ $STATUS -eq 0 ]; then
  echo "✓ OtaKit release published, tagged with the current runtimeVersion."
  # The record of what the phones have. From the push hook, the hook moves and pushes it itself,
  # after git's own push (pushing from inside that push races it). Elsewhere it is moved here and
  # pushed, best-effort: an environment that can't push (Xcode Cloud's read-only access) still
  # released, and a later release re-records it.
  if [ -n "${I360_TAGS_BY_HOOK:-}" ]; then
    :
  elif [ -z "$PHONES_FP" ]; then
    echo "  (No fingerprint to record — $PHONES_TAG unchanged; a later release records it.)"
  elif ! TAG_ERROR=$(git tag -f -a "$PHONES_TAG" -m "$PHONES_FP" HEAD 2>&1); then
    echo "  ⚠ Could not move the local $PHONES_TAG tag ($TAG_ERROR)"
    echo "    — the release above still succeeded; a later release records it."
  elif ! git push --no-verify --force origin "refs/tags/$PHONES_TAG" >/dev/null 2>&1; then
    echo "  (Could not push the $PHONES_TAG tag from this environment —"
    echo "   the release above still succeeded. A later release from an"
    echo "   environment with push access records it.)"
  fi
else
  echo "⚠ OtaKit release failed after retry. Retry manually when ready:"
  echo "    unset OTA_CHANNEL && otakit upload --release"
fi
exit $STATUS
