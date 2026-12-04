# shellcheck shell=bash disable=SC2034
# (sourced, not executed: the variables below are used by the scripts that source it)
# Release settings shared by pre-push-hook.sh and release-to-otakit.sh, named once (ARCHITECTURE.md §7).
RELEASED_TAG="released"                      # released/<target>: what users last received
SCREENSHOTS_DIR="assets/screenshots"         # in dist/: for the web manifest only
