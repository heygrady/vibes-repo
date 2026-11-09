---
title: "GitHub mode: a shared hot PR branch, released per milestone and recycled"
status: closed
track: standards
created: 2026-11-08
updated: 2026-11-09
---

football-scans' owner, 2026-11-08 (its ticket `261108-release-branch-ci-publishing`): "I want to
bend the rules and do a fat-pr, hot branch strategy where both are working along and commits are
happening like a hot local branch. Then one agent has a milestone. We pause and coordinate. Then
we do the release ceremony, which recycles the branch and updates main, then we launch the next
pr branch until the next agent has a milestone and needs to coordinate."

`skills/work-loop/references/github-mode.md` has one branch per session or theme, and a worktree
when the main checkout is someone else's branch. The variant for a repo where several agents
share one tree:

- one `hot/<n>` branch checked out in the main tree, with a draft PR to `main` open the whole
  time; agents commit there by the hot-branch rules (no worktrees);
- a milestone calls a release window (a log line like a repo job); the others reach a green commit
  and pause; board upkeep, commit pass, PR description, CI green, merge with a merge commit;
- recycle: `hot/<n+1>` from the new `main`, its draft PR, and a done line in the log.

## Done when

- [x] The variant in `github-mode.md`, with how a repo opts into it (`vibes.json`, AGENTS.md).
- [x] `vibes-publish release` handles it (merge, resync, tags), or the steps
      by hand are written out.
- [x] Proved on football-scans first release window (proved in vibes-repo PRs 2 and 3, vibes-model PR 1).

## Log

- 2026-11-08: filed from football-scans (release track).
- 2026-11-08 10:40: variant written (github-mode.md, "The shared hot PR branch"; cross-repo skill line on pinned worktrees). `vibes-publish release` from a PR branch: refuses links to other repos (`src/links-guard.ts`), and after the merge tags the version commits that rode in the PR, pushes those tags and runs the registry step unless a workflow has a `tags:` trigger. Decision: the version commits ride in the PR (ceremony agents hold at green; one CI run) instead of the changesets action's separate version PR, which also needs the Actions "create PRs" setting (off in vibes-repo and vibes-model: owner step). Recycle and re-link stay by hand (git switch -c; pkg-doctor link). Proof: vibes-repo's own first PR.
- 2026-11-09: Closed (completed). The variant is written and proved in vibes-repo PRs 2 and 3 and vibes-model PR 1 (the last box).
