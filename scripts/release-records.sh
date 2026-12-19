# shellcheck shell=bash disable=SC2034
# (sourced, not executed: the push hook's records of what users last received, ARCHITECTURE.md §7, What
# users have; here, apart from the hook's steps, so hub/test/release-records.test.js runs them.)
# Reads RELEASED_TAG (release-settings.sh), NATIVE_PATTERN (native-pattern.sh), LOCAL_SHA and STORE_FP;
# mark_released adds to the hook's TAGS_TO_PUSH.

# The stores' Fastlane lanes and records, named once.
FASTLANE_GOOGLE_LANE="deploy_google"
FASTLANE_HUAWEI_LANE="deploy_huawei"
GOOGLE_RECORD="stores-google"                # released/<this>: the build Google Play last accepted
HUAWEI_RECORD="stores-huawei"                # released/<this>: the same for Huawei AppGallery

# The fingerprint a released/<target> tag holds (its subject); empty without the tag.
released_fingerprint() { git for-each-ref --format='%(contents:subject)' "refs/tags/$RELEASED_TAG/$1"; }

# A release of <target> with <fingerprint>: its tag moves to the pushed commit, to be pushed on exit.
mark_released() {   # <target> <fingerprint>
  if git tag -f -a "$RELEASED_TAG/$1" -m "$2" "${LOCAL_SHA:-HEAD}" >/dev/null 2>&1; then
    TAGS_TO_PUSH+=("refs/tags/$RELEASED_TAG/$1")
  else
    echo "  ⚠ Could not move the $RELEASED_TAG/$1 tag — the next push will offer it again."
  fi
}

# Pushing from inside git's own push races it, so the tags go once it has exited (its process, the
# hook's parent) — detached, so neither the hook's end nor a Ctrl-C (a background job ignores it) stops
# them, and whether or not git's push was accepted (what was released is recorded either way), through
# the push hook, which lets a push without `vite` through untouched. If the machine stops first, a later
# release re-tags. Its own outcome can't reach this hook, which has ended by then.
push_released_tags() {
  [ ${#TAGS_TO_PUSH[@]} -gt 0 ] || return 0
  # shellcheck disable=SC2016  # $0 and $@ expand in the inner shell, on purpose
  nohup bash -c 'while kill -0 "$0" 2>/dev/null; do sleep 1; done
    git push --force origin "$@"' "$PPID" "${TAGS_TO_PUSH[@]}" >/dev/null 2>&1 </dev/null &
  echo "  (The ${TAGS_TO_PUSH[*]#refs/tags/} tag(s) will be pushed once git's own push has finished.)"
}

# A store's name, Fastlane lane and released/ record, set as STORE_NAME, STORE_LANE and STORE_RECORD.
use_store() {   # <store: google | huawei>
  case "$1" in
    google) STORE_NAME="Google Play"; STORE_LANE="$FASTLANE_GOOGLE_LANE"; STORE_RECORD="$GOOGLE_RECORD" ;;
    huawei) STORE_NAME="Huawei AppGallery"; STORE_LANE="$FASTLANE_HUAWEI_LANE"; STORE_RECORD="$HUAWEI_RECORD" ;;
    *) echo "✗ Unknown store '$1' — push stopped."; exit 1 ;;
  esac
}

# The native files (NATIVE_PATTERN), each one's path, mode and content as git stores it at the pushed
# commit, so a rebase that leaves them alone keeps it. Comments count here; a comment-only native change
# asks no store question anyway (the hook's native-cosmetic step).
native_fingerprint() {
  local listing entry status=0
  listing=$(mktemp) || return 1
  git ls-tree -r -z "$LOCAL_SHA" >"$listing" || status=$?
  if [ "$status" -eq 0 ]; then
    while IFS= read -r -d '' entry; do
      if [[ ${entry#*$'\t'} =~ $NATIVE_PATTERN ]]; then printf '%s\0' "$entry"; fi
    done <"$listing" | git hash-object --stdin || status=$?
  fi
  rm -f "$listing"
  return "$status"
}

# What a store build ships: the native files and the web bundle (<native fingerprint> <bundle
# fingerprint>), one fingerprint; empty when either is.
store_fingerprint() {   # <native fingerprint> <bundle fingerprint>
  [ -n "$1" ] && [ -n "$2" ] || return 0
  printf '%s %s' "$1" "$2" | git hash-object --stdin
}

# A store's record differs from this build (or there is no fingerprint to compare).
store_differs() { [ -z "$STORE_FP" ] || [ "$(released_fingerprint "$1")" != "$STORE_FP" ]; }

# The stores still without this build, for the native path and the OTA-failure fallback alike:
# STORES_DUE (their ids), STORE_NAMES and STORE_LANES (the manual command); a store that has it is
# said and left out, so no store gets the same build twice.
stores_due() {
  STORES_DUE=()
  STORE_NAMES=()
  STORE_LANES=""
  local store
  for store in google huawei; do
    use_store "$store"
    if store_differs "$STORE_RECORD"; then
      STORES_DUE+=("$store")
      STORE_NAMES+=("$STORE_NAME")
      STORE_LANES="${STORE_LANES:+$STORE_LANES && }fastlane $STORE_LANE"
    else
      echo "→ $STORE_NAME already has this build ($RELEASED_TAG/$STORE_RECORD)."
    fi
  done
}
