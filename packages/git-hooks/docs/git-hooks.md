# git-hooks

The commit hooks policy (toolchain skill, Git hooks), as code. Fast, quiet, honest: every commit
gets formatted and checked, nobody waits minutes, and nobody reads a wall of test output.

## pre-commit (`src/hooks.ts`, `preCommit`)

1. **Format the staged files** (`src/format.ts`) with the formatters for their type: `vp fmt`
   for JS/TS/JSON/CSS when there is a `vite.config.ts`, `ruff format` for Python when the root
   `pyproject.toml` uses ruff. Only in the working tree, and only files whose working copy matches
   what is staged; a file with other unstaged edits belongs to someone still working and is left
   alone. The formatted files are listed in `.git/vibes-hooks/formatted` for post-commit.
2. **Skip the gates** when every staged file matches `skip` (by default `*.md` and `.devnotes/`).
3. **Reuse the last result** when the working tree is the same tree the gates last ran on
   (`src/git.ts`, `treeKey`: the tree `git add -A` would write). A commit pass of eight commits
   runs the gates once.
4. **Run the gates** (`src/gates.ts`) in parallel, each in its own process group with colour off
   and `VIBES_ENV=ci` (the hooks are the `ci` environment class: vibes-config, explicit no-op),
   stopped at `timeoutSeconds` (60). Default gates: the root `check` and `test` scripts (`test` is
   the fast tier by contract). No `lint` or `fmt:check` gate: `check` contains both, so a green
   hook run means CI's checks pass on that tree (toolchain skill, commands, The CI contract).
   Full output goes to `.git/vibes-hooks/<gate>.log`.
5. **Summarize** (`src/summary.ts`): `✓ check 4.2s` plus any "N warning(s)" lines; on failure
   `✗ check failed`, up to 20 error lines and the log path; on timeout, a pointer to speeding up
   the slow tests (test-tiers skill).
6. **Exit 0**: red work is committed and reported, as the commit-everything contract says. With
   `"block": true` a failed gate stops the commit.

## post-commit (`postCommit`)

Commits the files pre-commit formatted, as they are in the working tree, with
`git commit --only --no-verify`, one commit per scope (`src/scope.ts`: the workspace folder,
`devnotes`, a skill name, or `repo`):

```text
style(block-store): format

Formatting for 4a0b07e; formatting is always safe.

Committed-by: vibes-hooks (post-commit), format pass
```

`VIBES_HOOKS_FORMAT_COMMIT` keeps that commit from triggering itself (and
`VIBES_PUBLISH_COMMIT`, the publish package's own commits).

Then, in a repo with `.changeset/config.json`, the **changeset pass** for the commit just made:
`changesetPass` from `@heygrady/publish` (a dependency, imported only then), which follows a
bumping commit with `chore(<folder>): update changeset`
(`packages/publish/docs/hook.md`). Without the package it says it skipped, and nothing else
changes.

## pre-push (`src/pre-push.ts`, `prePush`)

Guard on by default in every repo (owner, 2026-11-08: feature-branch ceremony is the baseline, even
local-only): `main` changes only by merge, so `["main"]` is protected unless `vibes-hooks.json`
sets `protectedBranches` (the override; an explicit `[]` opts out and a push to `main` says so once). It reads git's stdin lines (`<local ref> <local sha> <remote ref> <remote sha>`)
and exits 1 for any push whose remote ref is `refs/heads/<protected>`, deleting included, with a
message that says to push the feature branch and open or merge the PR with `gh`. Tags and other
branches pass. `VIBES_HOOKS=off` skips it like the other hooks. A guard
on the real failure only: no heuristics. Tests (`tests/pre-push.test.ts`), design goals:

- refuses a protected push: an agent cannot push straight to `main`, and is told the PR route.
- refuses deleting it: removing the protected branch is the same breach.
- passes other branches and tags: the feature-branch push and `vX` tags stay free.
- protects `main` with no config; an explicit `[]` opts out and says so once.
- as a program: git's stdin and `vibes-hooks.json` (or its absence) reach the command through the installed hook.

## Config (`src/config.ts`)

Defaults come from the repo's toolchain. `vibes-hooks.json` at the root overrides any of `format`
(`[{ "pattern": "<regex>", "command": ["cmd", "args"] }]`), `gates`
(`[{ "name", "command" }]`), `timeoutSeconds`, `block`, `skip` and `protectedBranches`.

## install (`src/install.ts`)

Writes `.githooks/pre-commit`, `post-commit` and `pre-push` (small shell scripts that run
`yarn vibes-hooks <hook>`), and sets `core.hooksPath` to `.githooks`. A hook file it did not
write is left alone and reported, so a repo may add its own (stock-vibes' `commit-msg` runs
commitlint). In a linked worktree it turns on `extensions.worktreeConfig` and sets
`core.hooksPath` with `--worktree`: worktrees share `.git/config`, and a plain setting would
point the main checkout at this tree's hooks.

`--runner node` is for a repo without Yarn (a Deno repo): the scripts run
`node "$HOME/projects/vibes-repo/packages/git-hooks/src/cli.ts" <hook>`, this package's own entry
by path (written from `$HOME` when it lives there), so they need vibes-repo checked out with
`yarn` run, and Node 24 (it strips the types). Such a repo has no `check` script for the default
gates, so `vibes-hooks.json` names them, and the same goes for formatting: with no `vite.config.ts`
nothing formats, so name a `format` entry too (for example `deno fmt`) if the repo wants it. For
example:

```json
{
  "gates": [
    { "name": "check", "command": "deno task check" },
    { "name": "rules", "command": "node $HOME/projects/vibes-repo/packages/code-rules/src/cli.ts --staged" }
  ]
}
```

A gate's result is reused for the same working tree; `code-rules --staged` with a baseline fails
the same whatever is staged (an untouched file cannot regress), so the reuse is safe.
