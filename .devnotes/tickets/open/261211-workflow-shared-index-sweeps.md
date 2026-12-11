---
title: "Commits in a shared tree sweep other sessions' staged files"
status: open
track: workflow
created: 2026-12-11
---

## Goal

On a fat hot branch several sessions share one git index. On 2026-12-11 in tecmo, three times, one
session's commit carried another session's staged files (a staged deletion; three new block-flow
modules). Nothing was lost, but the commits were mislabelled and one needed a follow-up fix. The
cause: a session stages with `git add` and later commits with a bare `git commit` (or a
commit-everything pass commits "everything staged"), which takes whatever anyone else staged
meanwhile.

## Plan

1. **Rule (work-loop `hot-branch.md`, commit-everything):** in a shared tree, commit by pathspec
   (`git commit -- <paths>`, which commits only those paths and leaves others' staged files
   staged); `git add` a new file only in the same command as its commit; never leave files
   staged between steps.
2. **commit-everything's scoped pass** already takes `--paths`; make the full pass group by package
   and commit each group by pathspec too, so it never commits "the index".
3. **A hook guard (vibes-hooks pre-commit), if cheap:** warn when the commit holds staged paths
   that the committing command did not name. Only if it can tell without false alarms; otherwise
   the rule is enough.

## Done when

- [ ] The work-loop and commit-everything skills say commit by pathspec in a shared tree.
- [ ] commit-everything's full pass commits by pathspec per group.
- [ ] (optional) the hook warns on swept paths without false alarms.

## Log

- 2026-12-11: filed after three sweeps in tecmo (`4b2da3f1b`, `3d6d0426d` and one more).
