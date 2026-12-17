#!/usr/bin/env bash
# Runs dprint on the files that the branch adds, and never on the files it only edits or leaves.
#   scripts/format-added-files.sh [check|fmt] [target]
# check (the default) fails when an added file is not formatted; fmt formats them. The branch is
# compared with its target, origin/main by default. dprint formats from the commit that added
# dprint.json: when the target does not hold it yet, the files added before that commit are left out.
set -euo pipefail

mode=${1:-check}
target=${2:-origin/main}
case "$mode" in
  check | fmt) ;;
  *)
    echo "usage: $0 [check|fmt] [target]" >&2
    exit 2
    ;;
esac

start=$(git merge-base "$target" HEAD)
if ! git cat-file -e "$start:dprint.json" 2>/dev/null; then
  added=$(git log --diff-filter=A --format=%H -1 -- dprint.json)
  if [ -n "$added" ]; then
    start="$added^"
  else
    # dprint.json is not committed yet
    start=HEAD
  fi
fi

# The working tree, so that fmt also takes the new files staged but not committed
files=()
while IFS= read -r file; do
  files+=("$file")
done < <(git diff --name-only --diff-filter=A "$start")

if [ ${#files[@]} -eq 0 ]; then
  echo "No file added since $(git rev-parse --short "$start")."
  exit 0
fi

dprint "$mode" --allow-no-files "${files[@]}"
