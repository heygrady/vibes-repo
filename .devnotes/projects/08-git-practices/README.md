# 08: git practices, local first and GitHub when it is on

Track: [workflow](../../tracks/workflow.md). Ticket:
[261204-workflow-git-practices](../../tickets/open/261204-workflow-git-practices.md). Status: plan
written; owner decisions pending (plan items 5, 7, 10).

## Why

Owner, 2026-12-04: "Overall we like our workflow but there are undoubtedly odd things we're doing
that are inefficient or not the best way to do it. We broadly want to follow the PR release
workflow with hot local branches and as much of the release ceremony automated as possible. We may
be missing an opportunity to make our source control policies aligned and our tooling instructions
on spec. I think our commit everything command is directionally correct and has been working well
for me as far as being effective. We've been using the release process as well. The story for
committing through cross-cli sub-agents is not yet smooth and we've been fighting the rig a
little bit."

## Goals

1. Local git practices and release branches even without GitHub and PRs; the GitHub ceremony is
   optional.
2. Full GitHub CI release automation when GitHub is enabled (GitHub Packages, tags, Actions).
3. Conventional commits by package.
4. Fully automated changesets, even for Python.

## Reports

- [261204-git-inventory](reports/261204-git-inventory.md): how vibes-repo, vibes-model and
  vibes-package use git today (hydrogen, low tier).
- [261204-git-plan](reports/261204-git-plan.md): review against the goals and mainstream
  practice, and the four-phase plan (neon, medium effort). The driver spot-checked its claims: no
  `@changesets/cli` installed, no GitHub Releases created, the commit-msg hook off by default,
  kept changesets recomputed from git in `planVersions`.

## Phases

1. **Quick fixes and doc drift**: post-commit stops busting the pre-commit gate cache, commit-msg
   on with one Conventional Commits parser, stale docs and CLI seams reconciled.
2. **Real local-only mode and clean changesets**: `publish.remote: "none"` (or no remote) wired
   through `vibes-flow` (ceremony still assumes GitHub); decide on dropping the per-commit
   `chore(<folder>): update changeset` commits (item 5).
3. **Full GitHub CI release automation**: GitHub Releases from `vibes-publish ci`; optional
   server-side required checks on `main` through an App token (item 7); one `ci.yml` across repos.
4. **Smooth cross-CLI worker commits**: tree-diffing and the commit request move from relay
   prompts into `rig_core.worker`; scoped commits for relays versus driver-owned commits
   (item 10).

Detail, evidence and file references: [the plan](reports/261204-git-plan.md).

## Waiting on the owner

Plan items 5 (drop per-commit changeset commits), 7 (required CI checks via a GitHub App token)
and 10 (scoped relay commits versus driver-owned).
