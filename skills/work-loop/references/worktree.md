# Worktrees and portability checks

This reference owns **exceptional worktrees** for the `work-loop` skill: when to use one, how to
create and land it, and how a fresh worktree serves as the portability check. It exists to keep
day-to-day work on the main tree's hot branch while giving exceptional changes a clean procedure.
Day to day, work stays in the main tree on the hot branch ([SKILL.md](../SKILL.md#1a-the-hot-branch)).
- Read [hot-branch.md](hot-branch.md) when coordinating on a shared branch.
- Read [github-mode.md](github-mode.md) when landing or checking a PR in a GitHub-mode repo.

**What it costs:** `node_modules` (about 0.8 GiB), whatever it builds, and work nobody else can see. Put it in
your scratchpad, push its branch the day you commit to it, and remove it when the task ends. An `example-legacy` worktree
outlived its session in December 2026: 5.5 GiB, three unmerged commits, and scripts that four tickets
cited, all in one place.

## When to use a worktree

Use a worktree only for the exceptional change that cannot land in small green passes (or when the
main checkout is someone else's branch outside the shared-hot-PR-branch variant). A fresh worktree
is also the **portability check**: a tree with none of the main tree's untracked state (`.local/`,
`.archive`, linked packages, caches, env files) that installs (`yarn && uv sync`) and passes check,
the fast tests, and CI shows the repo runs anywhere.

## Creating a worktree

```sh
git worktree add ../<repo>.<slug> -b <type>/<slug>
yarn && uv sync
yarn vibes-hooks install   # sets the hooks for that worktree only
```

- Inside the branch, the shared-branch rules in [hot-branch.md](hot-branch.md) hold.
- Tags are shared by every worktree of a repo, so a stray local tag made in one breaks the next
  ceremony in another.
- `main` is checked out in the main tree, so a worktree never switches to it.

## Portability-check failures

Sort what fails in a fresh worktree by kind, and fix the kind, not the one machine:

- **Hard-coded path**: an absolute path or a home folder in code, config, or a test; paths come from
  the storage config, asset records, or the registry.
- **Untracked input**: a test or tool reads a file that only the main tree has; a fixture belongs in
  git, or the test is a data audit and not a test.
- **Editable link**: the code imports another checkout through a link (`yarn link`, a portal, a path
  dependency); the pinned published version must resolve alone. (A hot-linked worktree is the only
  deliberate exception.)
- **Archive walk**: a fast test or check that reads the archive drive or a big local store.
- **Environment**: a missing tool, version, or secret that the repo should declare (`.node-version`,
  `.python-version`, the docs) and does not.

## Landing a worktree

- **In GitHub mode:** from the worktree, `yarn vibes-flow ceremony --next <type>/<slug> "<what>"`
  (or `land`, once the PR exists) works on that worktree's branch only: it versions nothing (CI on
  `main` does), merges the PR, deletes the branch locally and on origin, leaves the main tree and
  its branch alone, and ends the worktree on the new branch cut from the merged `origin/main`
  (without `--next`, on a detached `origin/main`). Its record is the worktree's own; the main
  tree's hot branch picks up `main` at its own next ceremony. Outside GitHub mode the ceremony
  refuses (`worktree`), because versioning on the branch makes tags every worktree shares. A
  ceremony that stops leaves no version commits or tags: it refuses a tag that exists before it
  announces (`tags-taken`), and undoes a version step that fails half way. Both need the repo's
  `@heygrady/flow` current: a `^0.x` pin never moves on its own (`repo-doctor links`,
  `pin --latest`).
  By hand after a PR merges: `git worktree remove ../<repo>.<slug>` and
  `git branch -d <type>/<slug>` from the main checkout.
- **In the main tree (local-only):**
  1. `git merge --no-ff <type>/<slug>` (the merge commit keeps the atomic commits together). If the
     merge refuses because of uncommitted files, run the commit pass first.
  2. `git worktree remove ../<repo>.<slug>`
  3. `git branch -d <type>/<slug>`
