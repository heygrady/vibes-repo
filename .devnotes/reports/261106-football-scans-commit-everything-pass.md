# Commit-everything pass, football-scans (2026-11-06)

**Helped:** The skill's happy path was clear. Format, check, test, group by file, commit, re-look was easy to follow in order. The "only add and commit" rule was useful because the tree had other agents' changes in it.

**Got in the way:**
- `yarn check` exits with warnings only (13 code-rules, 4 pkg-doctor), and the skill does not say whether warnings count as red. I treated them as not red and reported them.
- The skill says "commit what is there" but does not say how to group a package's new files. I split by concern (docs vs tests) in football-scans.
- The hooks printed their summary after commit, so the check result was known only after the commit was already made.

**Wrong or out of date:** Nothing clearly wrong. The skill assumes diagnostics go into the same repo as the commits. In football-scans the report belongs in vibes-repo's `.devnotes/reports/`, so this report is outside the commit pass and was not committed there.

**Result:** 3 commits (2b59348, d79e7b3, 1129b01). `git status` in football-scans is clean. Nothing pushed.

## Addressed

- 2026-11-06: commit-everything step 3 says warnings are not red; step 4 gives the docs/tests split as the example of splitting a package's new files.
