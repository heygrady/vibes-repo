---
title: vibes-flow branch refuses while another feature branch is open
status: open
track: workflow
created: 2026-12-10
---

## Goal

`yarn vibes-flow branch` opens a new hot branch from `origin/main`. Its "a branch is already
open" check reads the BRANCH OPEN lines on `origin/main`'s log, but a branch's own BRANCH OPEN
line lives on that branch until it lands, so a second `branch` cannot see the first. On
2026-12-10 (vibes-repo) a lead ran `git checkout main` then `branch`, and an agent's open
`feat/code-rules-patterns` and its uncommitted work moved onto the new branch (no loss; report
`.devnotes/reports/261210-vibes-flow-branch-switched-open-branch.md`).

## Done when

- [ ] `branch` refuses when any local or origin `<type>/<slug>` branch not merged into `main`
      carries a BRANCH OPEN commit, naming it and saying to commit there (`--force` for a
      deliberate second branch).
- [ ] `branch` run while the current branch is such a branch joins it (as it already does when
      the log shows it), never switches.
- [ ] A test of each case; the work-loop skill's hot-branch section says it.
