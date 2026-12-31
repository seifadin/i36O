# shellcheck shell=bash
# (sourced, not executed: by pre-commit-hook.sh; here so hub/test/release-records.test.js runs it.)
# The version chosen for a native change waits in .git/i360-pending-release.json until its store
# submission, which only the push hook removes: a submission by hand, or an iOS-only release, leaves it
# behind. So a waiting version counts only while no store version was built from it.

# Whether a store version <X.Y.Z> exists: its vX.Y.Z tag (docs/CONTRIBUTING.md), here or on the remote.
version_released() {   # <version>
  git rev-parse -q --verify "refs/tags/v$1" >/dev/null && return 0
  git ls-remote --exit-code --tags origin "refs/tags/v$1" >/dev/null 2>&1
}

# pending_version <state file> <package.json's version>: prints
#   none       no version is waiting (no file, unreadable, or another version than package.json's)
#   released   one is, but a store version was already built from it: a leftover
#   waiting    one is, and it isn't released yet
pending_version() {
  local version
  [ -f "$1" ] || { echo none; return 0; }
  version=$(node -p "try { JSON.parse(require('fs').readFileSync(process.argv[1], 'utf8')).version || '' } catch { '' }" "$1" 2>/dev/null) || version=""
  if [ -z "$version" ] || [ "$version" != "$2" ]; then echo none
  elif version_released "$version"; then echo released
  else echo waiting
  fi
}
