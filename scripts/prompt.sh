# shellcheck shell=bash
# (sourced, not executed: by pre-commit-hook.sh and pre-push-hook.sh, so their questions work alike)
# One-key y/N answers: "y", "Y", or "غ" (the same key on an Arabic keyboard), read with
# LC_ALL=C.UTF-8 so "غ" is one character in any locale (ARCHITECTURE.md §9).
is_yes() { [[ $1 == [Yy] || $1 == 'غ' ]]; }

# confirm "<question>": asks "  <question> (y/N) " and reads one key from the terminal (/dev/tty:
# a hook's stdin may hold git's input, already read); true for yes. No terminal stops the hook, as
# a failed read did under set -e before this was shared.
confirm() {
  local answer
  LC_ALL=C.UTF-8 read -p "  $1 (y/N) " -n 1 -r answer < /dev/tty || exit 1
  echo
  is_yes "$answer"
}
