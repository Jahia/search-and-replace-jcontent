---
repo: Jahia/search-and-replace-jcontent
checks:
  - scripts/format-added-files.sh check origin/main
---

# Review rules of search-and-replace-jcontent

dprint formats the files that a change adds, with the shared configuration of `dprint.json`. The
check above is the one that the build workflow runs on each pull request. A file that the change only
edits keeps its format.
