# The hot branch

This reference owns **shared-branch coordination** for the `work-loop` skill: how multiple
agents work in one tree without stepping on each other, and how repo jobs and heavy-local jobs
are scheduled. It exists so `SKILL.md` stays focused on the seven-step path while every shared-tree
rule has one home. Read [SKILL.md](../SKILL.md) for the full work loop,
[worktree.md](worktree.md) when a change cannot land in small green passes,
[github-mode.md](github-mode.md) when working in a GitHub-mode repo, and
[processes.md](processes.md) when spawning background pools or servers.

## What needs coordination

- **Fix what you hold.** Do it while you are thinking about it; do not punt work at a domain
  boundary or stop to ask when ownership is unclear. Take the default answer and define the default
  outcome yourself.
- **Coordinate only when needed:**
  - a **hot file** another agent is actively editing right now;
  - **shared ceremonies and big jobs** that genuinely need coordination: releases, merges to
    `main`, repo jobs, heavy-local jobs, shared GPU bookings, corpus runs, and the commit pass on a
    busy tree.

## Checking other sessions (Rex)

Many sessions run in Rex panes. When you need to know what another session is running, what it
expects, or what it is waiting on — questions logs and the job queue cannot answer — check
read-only with Rex:

- Check whether you are in Rex: `REX_BLOCK` is set in the environment, or run `rex whoami --json`.
- List other sessions' panes by label: `rex block ls`.
- Read a pane's screen without touching it: `rex capture -b <block-id> --trim`.

The `rex` skill (`rex skill show`, or the loaded `rex` skill where installed) is the reference.
Reading never interrupts another session. Never type into another pane (`rex send`, `rex send-key`)
to coordinate: that interrupts it. Messages between sessions still go through the session-to-session
channel ([cross-repo](../../cross-repo/SKILL.md), Messages between sessions).

## Baseline

Everyone works on the **hot branch**: the one branch checked out in the main tree, shared by every
agent. **The baseline in every repo, GitHub or local-only, is a feature-branch hot branch
(`<type>/<slug>`, `vibes-flow branch`), with `main` moving only by merge**: a merged PR in GitHub
mode, a local `--no-ff` merge at the release ceremony in a local-only repo. The pre-push guard
(`vibes-hooks`) refuses a push to `main` by default. A repo that still works on `main` adopts this
at its next ceremony. When it is cut, merged to `main` and pushed is agreed and scheduled like any
job, and noted in the log. Your track and ticket are your branch.

- Other agents' files live in this tree too, so `git add` and `git commit` are all you need here.
  Branch switching, stashes and resets would move everyone's files.
- **One hot branch at a time.** `vibes-flow branch` on a feature branch joins it; on `main` it
  refuses (`branch-open`) while another unlanded branch, local or on the remote, carries its open
  commit, and names it: switch to that branch and commit there. `--force` is for a deliberate
  second branch only.
- **Expect your files to move under you.** Another session's commit pass may format and commit
  your work at any time; the hooks and `yarn fmt` autoformat as part of committing. A file that
  changed on disk, or your change landing in a commit you did not make, is normal and nothing is
  lost: re-read the file before your next edit and carry on. No need to investigate or report it.
- **Someone else's dirty file** says whose it is: `vibes-flow status` puts the open ticket that
  names it (or `unclaimed`) beside it, and the tickets, the log and the commit history say what
  is happening. No coordination is needed in the common case: a whole-tree pass commits it, or a
  scoped pass (`--paths`) leaves it alone. A ceremony's start refuses undeclared dirty files
  (`dirty-tree`, naming them): run a whole-tree pass and go on. The merge and the finish do not:
  the switch to `main` carries others' files across, and only a file `main` also changed stops it
  (`carry-conflict`, after the merge, nothing lost).
- **Declaring a package** is for work held uncommitted on purpose, and most work never needs it:
  `vibes-flow working <package> --for <30m|2h|1d> "<ticket>: <why>"` writes a `WORKING:` line;
  `status` shows it beside the package's files, a whole-tree `commit --plan` leaves the package
  out (lockfile too), and a ceremony starts over it. Rerun to renew, `--done` to end;
  it lapses by itself at its time. The unit is the package (a workspace folder or
  `skills/<name>`), the unit of the commit groups; `repo` and `devnotes` are everyone's. A system
  message to another session is the last resort, and then only to point at a declaration.

## Repo jobs and heavy-local jobs

- **Big changes are jobs.** Anything that touches a lot at once (a large split or move, a sweeping
  rename) is a repo job, scheduled like GPU, heavy-local and remote jobs: wait for the owning
  track to be quiet, announce it in today's log (`- REPO JOB: <what>, HH:MM, about N min.`), land
  it in small green passes, log it done. Small files and clear ownership keep this rare.
- **A long job writing a shared local store** (a SQLite database, a cache other jobs read) is a
  heavy-local job: log `- BUSY <store>: <what>, HH:MM, about N min.` and its done line, check for an
  open one before starting yours, and give writers a long busy timeout (minutes, not 30 s).
- **A job reaps what it spawns**: pools and servers stop on exit and on a signal (context
  managers, process groups, `atexit`): read [processes.md](processes.md) when spawning background
  processes or cleaning up orphans.

## Local-only repos

A local-only repo (`vibes.json` `publish.remote: "none"`, or not in GitHub mode and no git remote
by the name it gives) runs the same hot-branch loop through `vibes-flow`, with nothing fetched or pushed:
`vibes-flow branch <type>/<slug> "<what>"` cuts from the local `main`; commits as usual;
`vibes-flow ceremony` announces, gates, versions and tags on the branch (no PR, no CI wait: those
steps say no-op), commits the done line, merges it into `main` with `--no-ff`, deletes the branch
and cuts `--next`, in one go. A repo whose owner approves each merge sets `publish.checkpoint` in
`vibes.json` (or runs `ceremony --checkpoint`): the ceremony then stops ready to merge, and
`ceremony --merge` (or `finish` by itself) goes on. `finish` holds the tree's lock like the
ceremony. A declared package does not stop the ceremony's start here either: the version step
never writes or resets another session's files. A GitHub-mode repo with its remote missing is
never local-only: flow refuses (`no-remote`) rather than merge `main` locally. Detail: `vibes-flow` `docs/run.md`.

## Worktrees and GitHub mode

- **Worktree:** read [worktree.md](worktree.md) when a change cannot land in small green passes or
  for a portability check.
- **GitHub mode** (PR, CI, merge on green, CI versions on `main`; opt-in: `vibes.json`
  `publish.prs` and a line in `AGENTS.md`) replaces the local merge and backup of the finish: read
  [github-mode.md](github-mode.md) when working in a GitHub-mode repo. Where `vibes-flow` is
  linked, it carries the branch steps (`status`, `branch <type>/<slug> "<what>"`, `hold`/`unhold`,
  `working`);
  the hand steps are the fallback.
