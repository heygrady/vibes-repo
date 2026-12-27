# git-hooks

The commit hooks policy (toolchain skill, Git hooks), as code. Fast, quiet, honest: every commit
gets formatted and checked, nobody waits minutes, and nobody reads a wall of test output.

## pre-commit (`src/hooks.ts`, `preCommit`)

0. **Say what the disk needs** (`src/disk.ts`): at most one line that this project was over its size at the
   last nightly measurement, with what grew, once a day; and one when the machine is under its 15 GiB
   floor. Facts read in a millisecond, never a block, quiet in CI (repo-doctor `docs/storage.md`).
1. **Format the staged files** (`src/format.ts`) with the formatters for their type: `vp fmt`
   for JS/TS/JSON/CSS when there is a `vite.config.ts`, `ruff format` for Python when the root
   `pyproject.toml` uses ruff. Only in the working tree, and only files whose working copy matches
   what is staged; a file with other unstaged edits belongs to someone still working and is left
   alone. The formatted files are listed in `.git/vibes-hooks/formatted` for post-commit.
2. **Skip the gates** when every staged file matches `skip` (by default `*.md` and `.devnotes/`).
3. **Reuse the last result** when the working tree is the same tree the gates last ran on
   (`src/git.ts`, `treeKey`: the tree `git add -A` would write). A commit pass of eight commits
   runs the gates once. `vibes-flow commit --plan` runs check and test itself (`VIBES_ENV=ci`) and
   records them as this hook's result for that tree (`recordGates`), so a pass after a plan runs
   them zero times while the tree is unchanged; only when the plan ran every gate the hook config
   names (matched by command) within its time budget.
4. **Run the gates** (`src/gates.ts`) in parallel, each in its own process group with colour off,
   without the variables git exports to a hook (`GIT_DIR` and its kin: `withoutHookGit`; with them a
   test's temp-repo git writes to the real repository when the commit is in a linked worktree)
   and `VIBES_ENV=ci` (the hooks are the `ci` environment class: vibes-config, explicit no-op),
   stopped at `timeoutSeconds` (60). Default gates: the root `check` script, and the tests the
   uncommitted work reaches: `test:changed` when the root has it (vitest's `--changed` and
   `test-impacted run`, both measuring the working tree against HEAD; a lockfile, config or
   no-history change runs every test), else `test` (the fast tier by contract). The whole fast
   tier runs in the ceremony's gate (`yarn test` in `vibes-flow ceremony`). A full `yarn test`
   on the same tree answers the `test:changed` gate (`coveredBy`), so a plan's full run is reused.
   No `lint` or `fmt:check` gate: `check` contains both, so a green hook run means CI's checks
   pass on that tree (toolchain skill, `references/ci.md`, The CI contract). Full output goes to
   `.git/vibes-hooks/<gate>.log`.
5. **Summarize** (`src/summary.ts`): `✓ check 4.2s` plus any "N warning(s)" lines; on failure
   `✗ check failed`, then `failing: <test>, ...` when the run names failing tests
   (`src/failing-tests.ts`: pytest's `FAILED`/`ERROR` summary, vitest's `FAIL`/`×` lines; the end of
   a test run is often a duration table or another test's stderr), up to 20 error lines and the log
   path; on timeout, a pointer to speeding up
   the slow tests (test-doctor skill, tiers) and, for the `test` gate, the three slowest tests the
   last `vibes-flow commit --plan` measured (`recordSlowTests`, `.git/vibes-hooks/slow-tests.json`;
   the killed run writes no per-test report of its own).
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

That is all post-commit does. There is no changeset pass any more: versions come from git history
alone, so no `chore(<folder>): update changeset` commit follows a bumping commit
([ADR 0003](../../../docs/decisions/0003-versions-from-git-history.md)).

## pre-push (`src/pre-push.ts`, `prePush`)

Guard on by default in every repo (owner, 2026-11-08: feature-branch ceremony is the baseline, even
local-only): `main` changes only by merge, so `["main"]` is protected unless `vibes-hooks.json`
sets `protectedBranches` (the override; an explicit `[]` opts out and a push to `main` says so once). It reads git's stdin lines (`<local ref> <local sha> <remote ref> <remote sha>`)
and exits 1 for any push whose remote ref is `refs/heads/<protected>`, deleting included, with a
message that says to push the feature branch and open or merge the PR with `gh`. Tags and other
branches pass. So does the bootstrap: a push that creates a protected branch on a remote that
has none (remote sha all zeros, as `gh repo create --push` or the first `git push -u origin main`
sends), since there is nothing yet to protect and no base for a PR; it says so and names
`repo-doctor gh protect`. `VIBES_HOOKS=off` skips it like the other hooks. A guard
on the real failure only: no heuristics. Tests (`tests/pre-push.test.ts`), design goals:

- refuses a protected push: an agent cannot push straight to `main`, and is told the PR route.
- refuses deleting it: removing the protected branch is the same breach.
- lets the first push create it: a new remote's `main` has no PR route (owner, 2026-12-03: "a
  bootstrapping issue"); only a remote sha of all zeros counts, so every later push is refused.
- passes other branches and tags: the feature-branch push and `vX` tags stay free.
- protects `main` with no config; an explicit `[]` opts out and says so once.
- as a program: git's stdin and `vibes-hooks.json` (or its absence) reach the command through the installed hook.

## commit-msg (`src/commit-msg.ts`, `commitMsg`): on by default

On unless `vibes-hooks.json` sets `"commitMsg": false` (work-loop `references/choices.md`):
versions come from the messages, so a misparsed commit silently loses its bump (ADR 0003). The
check is the one strict Conventional Commits 1.0 parser in `@heygrady/publish` (`messageProblems`,
`parseCommit`), shared with `vibes-publish` and `vibes-flow commit`: a known lowercase type
(`feat fix refactor perf test docs style build chore ci revert`), an optional scope with no
spaces, an optional `!`, a colon and exactly one space, a header of at most 100 characters, and a
blank line before any body, and a subject that starts lowercase (commitlint's `subject-case`; a first
word with a capital past its first letter, such as `AGENTS.md`, `CI`, `ADR` or `MarketStore`, is an
identifier and passes). Comment lines are ignored and messages git writes itself (`Merge `,
`Revert "`, `fixup!`, `squash!`, `amend!`) pass.

The scope is checked like commitlint's `scope-enum` (`commitScopes` in `@heygrady/publish`,
`src/scopes.ts`). Allowed, derived from the repo: every workspace folder name (TS and Python, as
repo-doctor finds them), each folder under `skills/`, each kept changeset (`.changeset/<name>.md`,
the scope a `--plan` group uses), and the repo-wide `repo devnotes docs deps ci release templates
version`: so `style(<scope>): format`, `chore(version): <tag>`, the done and pin commits and every
`vibes-flow commit --plan` group pass. No scope (`feat: x`) passes; `feat(a,b): x` checks each.
A refusal names the bad scope, the nearest match and the allowed list. Config, in the same
`commitMsg` key: `{ "scopes": { "extra": ["brand"] } }` adds scopes, `{ "scopes": false }` turns
the scope check off (the rest of the check stays). `false` and `{ "command": ... }` leave scopes
to the repo's own linter, and `vibes-flow commit` skips them too. History is never scope-checked.

`"commitMsg": { "command": "yarn commitlint --edit" }`
still runs the repo's own linter with the message file last, and its exit status is the hook's,
but repo-doctor warns: use `true`. It blocks a bad message (exit 1): a check that only warned
would let the bad version through. `VIBES_HOOKS=off` skips it. Tests
(`tests/commit-msg.test.ts`), design goals: it passes what the standard writes and git's own
messages, and names what is wrong otherwise; on by default; the installed hook blocks a bad
commit; `false` writes no hook; a named command is run instead; the scope is checked against the
repo's derived set plus `scopes.extra`, and `scopes: false` turns that check off.

## Config (`src/config.ts`)

Defaults come from the repo's toolchain. `vibes-hooks.json` at the root overrides any of `format`
(`[{ "pattern": "<regex>", "command": ["cmd", "args"] }]`), `gates`
(`[{ "name", "command", "coveredBy"? }]`; `coveredBy` names a command whose run on the same
tree also answers the gate), `timeoutSeconds`, `block`, `skip`, `protectedBranches` and
`commitMsg` (default `true`; `{ "scopes": { "extra": [...] } }` or `{ "scopes": false }` shape the
scope check).

## install (`src/install.ts`)

Writes `.githooks/pre-commit`, `post-commit` and `pre-push`, and `commit-msg` unless
`vibes-hooks.json` sets `"commitMsg": false` (small shell scripts that run `yarn vibes-hooks <hook>`; `commit-msg`
passes git's message file), and sets `core.hooksPath` to `.githooks`. A hook file it did not
write is left alone and reported, so a repo may keep its own (a data workbench runs commitlint from
`.vite-hooks/commit-msg`). In a linked worktree it turns on `extensions.worktreeConfig` and sets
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
