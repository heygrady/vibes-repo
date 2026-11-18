# Worktrees and portability checks

This reference owns **exceptional worktrees** for the `work-loop` skill: when to use one, how to
create and land it, and how a fresh worktree serves as the portability check. It exists to keep
day-to-day work on the main tree's hot branch while giving exceptional changes a clean procedure.
Day to day, work stays in the main tree on the hot branch ([SKILL.md](../SKILL.md#1a-the-hot-branch)).
Read [github-mode.md](github-mode.md) when landing or checking a PR in a GitHub-mode repo.

## When to use a worktree

Use a worktree only for the exceptional change that cannot land in small green passes. A fresh
worktree is also the **portability check**: a tree with none of the main tree's untracked state
that installs and passes check, the fast tests and CI shows the repo runs anywhere.

## Creating a worktree

```sh
git worktree add ../<repo>.<slug> -b <type>/<slug>
yarn && uv sync
```

- Tags are shared by every worktree of a repo, so a stray local tag made in one breaks the next
  ceremony in another.
- Sort a portability-check failure by kind: hard-coded path, untracked input, editable link,
  archive walk, environment
  ([github-mode](github-mode.md#a-fresh-worktree-is-the-portability-check)).

## Landing a worktree

- **In GitHub mode:** a worktree lands its own branch:
  `yarn vibes-flow ceremony --next <type>/<slug> "<what>"` from the worktree, which never versions
  on the branch and ends on the new branch from `main` (it cannot switch to `main`, which the main
  tree holds). Outside GitHub mode it refuses (`worktree`) before changing anything. Both need the
  repo's `@heygrady/flow` current: a `^0.x` pin is a minor behind until `repo-doctor pin --latest`.
- **In the main tree:**
  1. `git merge --no-ff <type>/<slug>` (the merge commit keeps the atomic commits together). If the
     merge refuses because of uncommitted files, run the commit pass first.
  2. `git worktree remove ../<repo>.<slug>`
  3. `git branch -d <type>/<slug>`
