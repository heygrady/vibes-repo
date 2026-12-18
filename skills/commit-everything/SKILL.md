---
name: commit-everything
description: Get everything in the repo committed using atomic conventional commits by package - the whole working tree, every agent's changes, formatted and checked first - under a relaxed, good-enough contract. The finish of the work loop, handed to a low-low agent (haiku, luna or hydrogen, whichever rig drives the session). A scoped pass commits only the paths it is given (`--paths`, a worker's result with `--paths-from`) in a busy tree. Use when asked to "use the commit-everything skill", "get everything committed", "commit everything", "commit it all", or to commit a named set of paths or a worker's changes.
---

# Commit everything

## The situation

Any number of agents may be working in this tree right now, each on its own track, each somewhere
between "just started" and "done". None of them stops to commit; you do it for all of them. You
will find finished work, half-finished work, notes, and the odd lint error left by an agent that
has not reached its own check step yet. All of it is normal.

You need only the code in front of you. The intent behind the work is already written down in
`.devnotes/` (tickets, tracks, today's log) by the other ceremonies, and those notes land in the
history through your commits too. A fresh agent or one reused from last time works equally well.

You are a low-low agent, the driving rig's low tier at low effort: haiku under Claude Code, luna under Codex,
hydrogen under agy, or whatever a repo names for another rig
([delegate/references/rigs.md](../delegate/references/rigs.md)). The pass is mechanical on
purpose, so the cheapest tier does it well; nothing here needs a bigger model.

## The promise

- **Everything gets committed.** `git status` ends clean. Nothing is held back for being
  unfinished, red or someone else's.
- **Commits are atomic and conventional, by package**, at the grain of whole files: one concern in
  one workspace per commit, as well as a reader can tell from the diff.
- **Good enough is the bar.** Nobody re-checks a commit pass, and that is the deal. Every commit
  says who made it, so readers know what they are looking at.
- **Nothing is lost or moved.** You only add and commit; other agents' files stay exactly where
  they left them.

## With `vibes-flow` (plan, write messages, apply)

**Commit only through `vibes-flow commit --apply`. Never `git commit`, never `git push`.** Where
the tool is linked, a plain `git commit` skips the grouping, the message check, the ceremony lock
and the push-to-a-merged-branch guard, and a pass that ends without `--apply` pushed nothing
(a commit agent did exactly that on 2026-12-04, and its commits sat unpushed). Every refusal
below has a way through that is not plain git.

In a repo with the `vibes-flow` tool linked (`yarn vibes-flow --help` works), the mechanical
steps of the happy path below are one command each, and only the messages are yours:

1. `yarn vibes-flow commit --plan > <scratchpad>/plan.json` (a path in your session scratchpad, never /tmp): runs `yarn fmt`,
   `yarn check` and `yarn test` (in the ci env class, and records the result as pre-commit's for
   that tree, so `--apply`'s commits do not run the gates again while the tree is unchanged),
   then prints the changed paths grouped by package, `.devnotes`, skills and the root, with a starting `type` and header `stub` for each. Red
   gates are listed in `gates` and do not stop it (red work is committed as it is; name it in
   your report). `slow` lists fast tests over a second: name them in your report too, as a
   warning (test-doctor skill, Tiers). A merge, rebase or cherry-pick in progress is refused.
2. Read the diff of each group and write its message on the command line, never in the JSON:
   `--message <group>=<message>` per group (the group's `id`, or its `scope` when only one
   group has it), starting from the group's `stub` (`feat(flow): `) with the summary from the
   diff (step 5 of the happy path says how), and `--trailer "Committed-by: ..."` once for all of
   them. Check them first: `yarn vibes-flow commit --apply <scratchpad>/plan.json --check <the same
   flags>` names every group with no message, a header that is not conventional or one over 100
   characters, and commits nothing. Splitting a group in two is the one reason to edit the plan
   file; do not add paths the plan lacks. An older `vibes-flow` whose `commit --help` has no
   `--message`: add a `message` to each group in the JSON instead.
3. `yarn vibes-flow commit --apply <scratchpad>/plan.json <the same flags>`: one `git commit -- <paths>`
   per group (hooks run on each), then pushes HEAD with tags when the repo opts in (`vibes.json`
   `publish.push: true` or GitHub mode); `--no-push` holds it back when the brief says so.
   Every message is checked before anything is committed, and one missing or bad message
   refuses the whole plan (`<group>: no message`) with nothing committed: write that group's
   message (from its `stub`, step 5) and run the same `--apply` again, or run it with `--check`
   first to see every such line at once. Never commit the one group by hand to get round it.
   Paths that already got committed
   meanwhile are dropped; paths the plan did not know are reported as left for the next pass.

**A scoped pass** (the brief names the paths, or a worker's result file): plan with
`yarn vibes-flow commit --plan --paths <path> [--paths <path> ...] > <scratchpad>/plan.json`, or
`--paths-from <file>` (a worker's `result-<n>.json`, whose `changed_by_repo` entry for this repo
is used; a JSON list; or one path per line); a folder means everything under it. Only those
changes are planned and committed; every other dirty file stays as it is, so this is the pass for
any agent committing in a busy tree: a relay committing its worker's paths
([agent-workers](../agent-workers/SKILL.md)), or a session whose neighbours hold work
uncommitted on purpose (never trim a whole-tree plan by hand for that). In a shared tree, leave
your changes unstaged until the pass (delete with `rm`, not `git rm`): the index is shared, and
another session's plain `git commit` takes whatever sits staged. A scoped plan formats
only its own paths, and a red gate there names its files `inside` and `outside` the scope: red
only outside (stderr `red only outside the scope`) does not block your scoped commit: commit and
name it in the report so the caller can fix or delegate it ([work-loop/references/triage.md](../work-loop/references/triage.md)). Steps 2 and 3, the
ceremony wait and the push are the same; "everything gets committed" and "`git status` ends
clean" mean everything in the scope. A plan with no groups (stderr `scoped: nothing to commit`)
is the whole pass: report `committed: nothing to commit`.

**Flow's own lines are already committed.** `vibes-flow` commits each log line it writes
(BRANCH OPEN, the ceremony's announce and done lines) at once, alone, with a
`Vibes-Flow: <kind> <branch>` trailer; a pass never waits for or sweeps them. A dirty day log is
other sessions' lines: commit it only when your scope names it.

**A declared package** (stderr `working: left out <package>`, the plan's `working`): someone
declared work in it (`vibes-flow working`, work-loop). A whole-tree plan leaves it out on
purpose; it is not left over and not yours to commit. Say it in one line of the report.

**A release ceremony is running** (`refused (ceremony): RELEASE CEREMONY <branch> since HH:MM;
your changes are safe uncommitted`, from `--plan` or `--apply`): not red, and not a reason to
commit by hand. This is the one exception to step 7's "never wait": you wait on the ceremony
that holds the tree, not on more changes to it. Wait for it: `yarn vibes-flow commit --plan --wait > <scratchpad>/plan.json` blocks until
the ceremony ends, then plans the tree on the branch it is on by then (run it in the background
if the harness's foreground limit bites); write the messages again from the new plan and apply.
`--apply` of a plan made before the ceremony is refused (`plan-invalid`, planned on another
branch): plan again the same way. `refused (branch-gone)` or `refused (on-main)` from `--apply`
means the push would strand the commits (the branch was merged or deleted, or the tree is on
`main` in GitHub mode): nothing was committed; stop and hand it back, the driving session moves
the tree to a live branch.

Without the tool, or where it refuses for any other reason, the happy path below is the same job by
hand and stays the description of what the tool does. By hand, look first: an open `RELEASE
CEREMONY` line with no done line in today's log, or a `lock:` line in `yarn vibes-flow status`,
means wait for it the same way.

## The happy path

Run every command here as is, with no `timeout` wrapper: macOS has none, and the hooks keep their
own time budget. A long check or test run (a fast tier of about a minute is normal in a big repo)
is part of the pass: wait for it (run it in the background if the harness's foreground limit
bites, and read the result from the run's own output, never a piped exit status), never skip it
or cut it short.

1. **Look.** Skim the repo's `AGENTS.md` for commit scopes and anything unusual about its commands,
   then `git status --short` and `git diff --stat`.
2. **Format.** `yarn fmt` (`deno task fmt` in a legacy Deno-first repo). Formatting is a repo
   contract: always safe on any file, and committing format changes in files other agents touched is
   fine and never a blocker ([work-loop/references/triage.md](../work-loop/references/triage.md)).
3. **Check and test.** `yarn check` then `yarn test` (a legacy Deno-first repo: `deno task check`, `deno task test`), every pass that includes anything other
   than Markdown (a Markdown-only pass skips both; the caller's brief names your effort): other agents' code is in the tree too, and this is often its first check. Tidy
   what is quick and clear (an autofix, an unused import). Red means errors and failing tests;
   warnings are not red. Red work gets committed as it is and named in your report so the caller can
   fix it or hand it to a subagent ([work-loop/references/triage.md](../work-loop/references/triage.md));
   do not edit a hot file another session is actively writing. Warnings an open
   ticket already covers (file sizes, missing `docs/`) are known: leave them and do not list them.
4. **Group by file.** Each workspace folder (`packages/x`, `tools/y`, `apps/z`), and any other
   folder the repo's `AGENTS.md` names as a scope (`skills/<name>` in vibes-repo), gets its own
   commit or few, split by concern when the files fall that way naturally (a feature, a fix, a
   formatting pass; a package's new `docs/` and its new tests are two commits, `docs` and `test`). `.devnotes/` changes get their own commit(s); when the group is large (a board
   reorganization), a few commits by concern (parked, closed, tracks, board and plan), not one. Root config and repo tooling go
   under `repo`, and so do skill links (`.agents/skills/*`, `chore(repo)`). The hook no longer commits changesets (ADR 0003): a hand-written
   override in `.changeset/` is `chore(<folder>)`. Lockfiles go with the change that caused them. A file that mixes
   two concerns goes whole into the commit for the bigger one. Small, well-organized files keep
   this rare. A file moved from one package to another is one commit, scoped by the destination
   and typed `refactor`, naming both paths (the plan does this; git keeps the rename). New files
   under a workspace that an ignore rule hides are in the plan's `ignored` list: git will not
   commit them, so say so in your report or fix the rule.
5. **Message.** `<type>(<scope>): <summary>`, lowercase, imperative, up to 100 characters. A group
   the plan marks `deletesOnly` removes files: say what went (`refactor(x): remove ...`), never "add".
   Lowercase means the summary's first letter, even for a name: `log the dependabot secret`,
   not `Dependabot secret set` (commitlint's `subject-case` refuses it). Wrap a body at 72. Types:
   `feat`, `fix`, `refactor`, `perf`, `test`, `docs`, `style`, `build`, `chore`. Scope is the
   workspace folder name, `skills/<name>`'s name, `repo`, `devnotes` or one the repo adds (`vibes-hooks.json`
   `commitMsg.scopes.extra`); the hook refuses any other and names the nearest. Write it from the diff. Then a blank line and the
   trailer: `Committed-by: <your model> (<effort>), commit pass`, naming the real model, not
   its tier (`haiku (low)`, `luna (low)`, `hydrogen (low)`); the effort is the one you were
   started with, or `default effort` if you were not told or your rig cannot set one.
6. **Commit only your paths:** `git add <paths>` (always first: a new file is unknown to
   `git commit -- <path>` until added), then `git commit -m "..." -- <paths>`. Naming
   the paths keeps anything another agent has staged out of your commit. A rename already
   staged (`R` in `git status`, a ticket `git mv`'d to `closed/`): leave the old path out of
   `git add` (it fails there, the file is gone) but name both in the commit,
   `git commit -m "..." -- <old> <new>`. A staged deletion (`D`, a `git rm`) is the same: leave it out of `git add`, name it in the
   commit. Repeat until
   `git status --short` is empty.
   The hooks run on each commit: they format what you stage (a `style(<scope>): format` commit
   follows yours) and print a few `vibes-hooks:` lines for the check and the fast tests. Read
   them. Getting things on policy is part of committing: fix the easy things they show (lint, a
   long line, a stale test) and commit the fix. Anything else follows the work loop's triage
   ([work-loop/references/triage.md](../work-loop/references/triage.md)).
7. **Stop.** You make one pass over the tree as it is now. Never watch for, poll or wait on later
   changes: they may be a half-written batch someone has not gated yet, and the next pass gets them.
   The one wait is `--plan --wait` while a release ceremony holds the tree (above), which waits for
   the lock to clear, not for the tree to change; the plan it then makes is still one pass over
   the tree as it is then. The only push is `--apply`'s, when the repo opts in; never run
   `git push` yourself.
8. **Report:** the commits (short hash and message), anything still red, anything added to
   `.gitignore`. In vibes-repo, other agents' diagnostic reports are files like any other: commit
   them.
9. **No diagnostic report of your own.** If this skill got in your way or said something wrong,
   put it in your report back, in a line; the agent that sent you files it when it is real
   ([work-loop/references/diagnostics.md](../work-loop/references/diagnostics.md)).

## The edges

- **A whole-tree reformat** (a repo job, a formatter switch) is not a normal pass: no formatter,
  hooks off, one `style(repo)` commit, then the rebaseline and `.git-blame-ignore-revs`. Follow
  [toolchain/references/reformat.md](../toolchain/references/reformat.md) instead of the happy path.

- **Only add and commit.** `stash`, `reset`, `checkout`, `switch`, `rebase` and `--amend` would
  move other agents' work. `git add -A` merges groups; `git add -p` needs a terminal.
- **Paths in zsh:** the agents' shell is zsh, which does not word-split an unquoted variable, so
  a path list in a variable arrives as one path. Use a quoted array or
  `git add --pathspec-from-file=-`.
- **Scripting the groups:** macOS runs bash 3.2, which has no `mapfile` or `readarray`; build a
  group's paths with `while IFS= read -r p; do ...; done` or name them by hand. Check a group is
  not empty before `git add`: `git add -A --` with no paths after it stages the whole tree.
- **The commit-msg hook refuses the message** (on by default: it blocks a header that is not
  strict Conventional Commits, at most 100 characters, a blank line before any body; a repo may
  run its own commitlint, whose lines start `✖`): **the commit did not happen**, though the pre-commit gates printed green
  first. Know it from `git commit`'s exit status or `git log --oneline -1`, never by grepping the
  output for a symbol. Read the `✖` lines, fix the message, and commit the same paths again. The
  usual ones: `subject-case` (the first word is capitalized), `scope-enum` (a scope the repo
  does not have: the hook's refusal lists them, or its `commitlint.config.ts` does), `header-max-length` (over 100), and in
  repos that keep it, `body-max-line-length` (a body line over 100).
- **A hook reports red:** it found something real. Fix it if it is easy, commit the fix, and
  say what is still red in your report. The hooks do not block unless the repo opted in; if one
  does, fix and commit again.
- **A hook says a gate went over its time budget:** the fast tests got slow. Speed up the slow
  test (`test-doctor` skill, Tiers; marking it slow needs a stated real need) if it is quick;
  otherwise report it.
- **A commit came out grouped wrong** (two packages in one): leave it, say so in your report, and
  carry on, push included. That is within "good enough"; nobody rewrites it.
- **`.git/index.lock` exists, or `cannot lock ref 'HEAD'`:** someone is mid-commit. Try again in
  a moment. If their commit swept up files you had staged, that is fine; say so in your report.
- **Files change while you work:** another agent is still going. Commit what is there; the next
  pass gets the rest.
- **Something untracked should never be committed** (`.env`, keys, caches, large data): add it to
  `.gitignore` in a `chore(repo)` commit and say so.

## Diagnostics

Step 9 above: a commit pass reports skill surprises back to its caller, not to vibes-repo.
