---
name: work-loop
description: How a piece of work moves in a vibes-style repo, from ticket to final report - ticket and log, the hot branch and repo jobs, work, format/check/test, optional rework and check-in, commit everything by package, report. Use at the start of any task bigger than a quick answer, when unsure whether to stop and ask the owner, and when the user says "wrap up", "finish", "commit", "hand off" or "ship it".
---

# Work loop

Seven steps, light on purpose. What matters is that intent is written down, the tree ends up
formatted, checked and committed, and the next agent can pick up from the files alone. Nobody
signs off on anything.

## Approval

- **Work is approved by default.** Write the intent down (ticket, log line, commit message), then
  do it.
- **The owner's word is the strongest approval there is, however softly it is put.** "Probably
  X", "lean toward Y", "let's try Z" is a decision. Act on it and record it with the quote and the
  date.
- **Improvements, not laws.** Any recorded decision can be revisited when there is a reason; write
  the new direction next to the old one rather than arguing in chat.
- **Fix bugs you find**, wherever they are, and leave what you touch better than you found it.
- **Stop and ask only for the stop list:**
  - money: anything billable, new paid plans;
  - data that cannot be rebuilt: deleting or overwriting originals, archives, other people's data;
  - shared resources other repos or agents depend on (a shared GPU, a corpus another repo owns),
    following the repo's protocol for them;
  - credentials and access;
  - outward-facing actions the repo has not opted into (publishing, posting, pushing somewhere new).

  The repo's `AGENTS.md` may add items. The disk floor (15 GiB free, machine-wide: disk-upkeep)
  and a floor a repo adds (a memory budget) are limits, not stop items, unless the repo says so:
  keep under it and record that. Anything else: decide, record, continue. Unsure? Do it as a proposal (say so in the ticket) and keep going.
- **What a repo declares** (the defaults it turns off, the opt-ins it takes, and where each is
  written): [references/choices.md](references/choices.md).
- A question that is not on the stop list goes in the ticket or the final report, not in a
  blocking prompt. The owner often gives direction first and reads reports later.

## Delegate the ceremony

Delegating in general (the brief, the red, yellow and green report, what to read and what to
trust): the [delegate](../delegate/SKILL.md) skill.

Stay on the work. The bookkeeping is a context switch, and an agent that reads its skill fresh
does it better. Hand it off with a short brief and keep going while it runs:

| Ceremony                               | Who         | Brief                                                                |
| -------------------------------------- | ----------- | -------------------------------------------------------------------- |
| Commits                                | Haiku agent | "Use the commit-everything skill to get everything committed using atomic conventional commits by package" |
| Tickets, board, track Now, today's log | Sonnet agent | What changed, what was decided (owner's words), what is open, which tickets (it follows `board-upkeep`) |

Each repo you touched gets its own commit pass, from that repo's root. Put in the brief any fact the
delegate cannot see in the files (a re-ingest you ran, a count): low-effort delegates do what the
brief says; use low effort for both. Board upkeep goes before the commit pass, so the notes land in
the commits. Trust the delegate: its commits are good as they are, so don't re-check or rewrite
them; read its report for anything red or open. Small notes you can write. Ask a delegate for
results as data files (TSV, JSON): harnesses may refuse a subagent writing a `.md`. **Nobody
merges by hand**: in GitHub mode a delegate runs `vibes-flow ceremony`, which lands the PR in code
(`land`). Outside it the main session runs `--merge` (a delegate cannot inherit the approval).

## 1. Ticket and log

- Start from the ticket you were given, or find the one that fits (`.devnotes/board.md`, the
  track's **Now**). Anything bigger than a quick fix gets a ticket; file one if none fits. A quick
  fix needs only the log line and the commit.
- Read the track the ticket names; its Now says what is in flight there. A track is an area of
  work, not an agent: one session may hold several tracks, and that shifts as work moves. Work
  in your repo whose track's Now shows nothing in flight is yours to take; don't ask which
  agent owns it. Other sessions may be working in this same tree right now.
- Add a line to today's log: what you are starting, on which track.
- **Glance at `.operator/`**, the operator's drop folder: a file there not under `done/` is
  something they left you. Process the ones your task touches, and clear old `done/` files
  (toolchain skill, `references/storage.md`, "The operator's folder").
- **Work that spans repos** (a package from another repo, a change it needs): the owner repo
  holds the ticket and the consumer a pointer; each repo touched gets its own log line, board
  and commit pass (`cross-repo` skill).

Conventions for tickets, tracks, board, log and projects: [references/devnotes.md](references/devnotes.md).

## 1a. The hot branch

Everyone works on the **hot branch**: the one branch checked out in the main tree, shared by every
agent. **The baseline in every repo, GitHub or local-only, is a feature-branch hot branch
(`<type>/<slug>`, `vibes-flow branch`), with `main` moving only by merge**: a merged PR in GitHub
mode, a local `--no-ff` merge at the release ceremony in a local-only repo. The pre-push guard
(`vibes-hooks`) refuses a push to `main` by default. A repo that still works on `main` adopts this
at its next ceremony. When it is cut, merged to `main` and pushed is agreed and scheduled like any
job, and noted in the log. Your track and ticket are your branch.

- Other agents' files live in this tree too, so `git add` and `git commit` are all you need here.
  Branch switching, stashes and resets would move everyone's files.
- **Expect your files to move under you.** Another session's commit pass may format and commit
  your work at any time; the hooks and `yarn fmt` autoformat as part of committing. A file that
  changed on disk, or your change landing in a commit you did not make, is normal and nothing is
  lost: re-read the file before your next edit and carry on. No need to investigate or report it.
- **Big changes are jobs.** Anything that touches a lot at once (a large split or move, a sweeping
  rename) is a repo job, scheduled like GPU, heavy-local and remote jobs: wait for the owning
  track to be quiet, announce it in today's log (`- REPO JOB: <what>, HH:MM, about N min.`), land
  it in small green passes, log it done. Small files and clear ownership keep this rare.
- **A long job writing a shared local store** (a SQLite database, a cache other jobs read) is a
  heavy-local job: log `- BUSY <store>: <what>, HH:MM, about N min.` and its done line, check for an
  open one before starting yours, and give writers a long busy timeout (minutes, not 30 s).
- **A job reaps what it spawns**: pools and servers stop on exit and on a signal (context
  managers, process groups, `atexit`): [references/processes.md](references/processes.md).
- **Worktree** only for the exceptional change that cannot land in small green passes: `git
  worktree add ../<repo>.<slug> -b <type>/<slug>`, `yarn && uv sync` there, merge back in step 6.
  Day to day the work stays in the main tree. Tags are shared by every worktree of a repo, so a
  stray local tag made in one breaks the next ceremony in another. A fresh worktree is also the
  **portability check**: a tree with none of the main tree's untracked state that installs and
  passes check, the fast tests and CI shows the repo runs anywhere. Sort a failure there by kind:
  hard-coded path, untracked input, editable link, archive walk, environment
  ([github-mode](references/github-mode.md#a-fresh-worktree-is-the-portability-check)). In GitHub
  mode a worktree lands its own branch: `yarn vibes-flow ceremony --next <type>/<slug> "<what>"`
  from the worktree, which never versions on the branch and ends on the new branch from `main`
  (it cannot switch to `main`, which the main tree holds). Outside GitHub mode it refuses
  (`worktree`) before changing anything. Both need the repo's `@heygrady/flow` current: a `^0.x`
  pin is a minor behind until `repo-doctor pin --latest`.
- **GitHub mode** (PR, CI, merge on green, CI versions on `main`; opt-in: `vibes.json`
  `publish.prs` and a line in `AGENTS.md`) replaces the local merge and backup of the finish:
  [references/github-mode.md](references/github-mode.md). Where `vibes-flow` is linked, it
  carries the branch steps (`status`, `branch <type>/<slug> "<what>"`, `hold`/`unhold`); the
  hand steps are the fallback.

## 2. Work

- Adding, moving or splitting code: the `code-organization` skill. Toolchain, new workspaces,
  commands: the `toolchain` skill.
- **Side quests:** a discovery that does not block the work (a bug elsewhere, an idea, a cleanup)
  is fixed now if it is quick; otherwise it becomes a ticket linked from yours, and you keep going.
  Write down what you are questing about before you start: a log line or your ticket's log. A
  tool or fix touches only what its errors name, or says first exactly what else it will change.
  A side quest that was aligned, on policy and done well is a good thing, even unplanned: record
  it after the fact (ticket, log, commit) and nobody unwinds it.
- **Plan resources before a job runs** at real scale (training, a corpus pass, a GPU job): its
  memory peak and what drives it, disk written and cleaned, CPU workers or GPU spec, and which
  machine. Write the plan in the ticket. Not knowing the peak means a self-review step is missing:
  measure on a tiny input first. On the Mac, an overrun is bad, so plan it, book it, then schedule
  it; on a leased GPU worker, using most of the memory is fine
  ([references/resources.md](references/resources.md)).
- Commit as you go when a piece stands on its own, or leave it all for step 6. Both are fine.
- Throwaway output goes in the repo's scratch area, never loose in the tree. A result that matters
  does not live only in scratch.
- Edit files with the editor tool, not `sed -i`: BSD sed on macOS needs `-i ''`, and a failed
  `sed` in an `&&` chain silently skips everything after it.

## 3. Format, check, test

Run the repo's commands: `yarn fmt`, `yarn check`, `yarn test` (toolchain skill, Root commands;
a legacy Deno-first repo has the same names as `deno task`s until it migrates). While editing, run the focused test instead.

- Formatting is always safe, on any file, whoever wrote it: run it freely and keep what it does.
- **Something red, anyone's: just fix it.** Assume a normal goof (a long line, a test out of step)
  and make things nice; one log line if it was someone else's.
- **Hot or not yours to finish** (a live job loads it, another track has it in flight): ticket it
  on that track's Now so its agent picks it up at its board ceremony, and move on. No watchers.
- **Broken for real**: raise the alarm. File a ticket on the owning track, then stop and tell the
  operator, with a message they can pass to that track's agent.
- Details and the message template: [references/triage.md](references/triage.md). Say plainly what is
  red; a visible red gets fixed, a hidden one bites someone later.

## 4. Rework (optional)

Read your own diff the way a reviewer would: names in the domain's words, code in the package that
owns it, no leftover debugging, no shims. Use `/simplify` or `/code-review` when the change is big
enough to deserve it. A bug found is a bug fixed. Skip this for small changes.

## 5. Operator check-in (optional)

Only for the stop list, or a fork where the owner's taste decides and both paths are expensive to
undo. Ask once, briefly, with a recommendation first. Otherwise write the question into the ticket
and carry on with the recommended path.

## 6. Finish

1. **Docs.** Fix any doc the change made wrong, now; you know best what it was. Behavior you
   added or changed gets its words in the package's `docs/` (the spec the tests check).
2. **Test doctor** for the tests you added or changed: the `test-doctor` skill, yourself for a
   file or two, or a Sonnet agent ("Use the test-doctor skill on `<package>`"). Every test has a
   design goal the docs state; nothing slow, redundant or asserting nothing. Packages with slow
   tests get the slow gate, and apps you changed that have e2e tests get the e2e gate
   (`test-doctor` skill, Tiers), each through a delegate that reports a summary.
3. **Leftovers** (a default): stop what your session started, then kill this repo's orphans by
   the orphan test, and log one line ([references/processes.md](references/processes.md)).
4. **Board upkeep** (Sonnet, `board-upkeep`): ticket logs, done-when, closing and filing tickets,
   board, track Now, today's log. Your brief: what changed, what was decided (with the owner's
   words), what surprised you, what is open.
5. **Commit everything** (Haiku): "Use the commit-everything skill to get everything committed
   using atomic conventional commits by package". The whole tree, everyone's changes. With `vibes-flow` linked the skill
   runs `vibes-flow commit --plan` and `--apply` (the agent only writes the messages).
6. **Worktree branch, if any.** In the main tree: `git merge --no-ff <type>/<slug>` (the merge
   commit keeps the atomic commits together), then `git worktree remove ../<repo>.<slug>` and
   `git branch -d <type>/<slug>`. If the merge refuses because of uncommitted files, run the
   commit pass first.
7. **Publish, when the owner says something is ready to release** (a model, a corpus version, a
   package another repo pins): the `publish` skill, after the commit pass; in GitHub mode with
   `vibes-flow`, `yarn vibes-flow ceremony` (it lands the PR; CI on `main` versions and publishes
   through a version PR). Outside GitHub mode most finishes skip this (`publish` skill, When).
8. **Backup** (opt-in). `git push --follow-tags` only if the repo's `AGENTS.md` says it backs up
   to a remote. Links to other repos may ride on a hot branch; a repo with collaborators or
   GitHub workflows keeps them off `main` (`cross-repo` skill).

## 7. Final report

Self-contained, for someone reading it later in another window. **Lead with red and surprises**;
green gets a line. Owner, 2026-11-08: "I trust you to know it's green; I want to learn when you
feel it's red." Then what changed, what was decided and on whose word, what is open and which
ticket holds it. Short; link the tickets rather than restating them.

Name the friction, each with where it is now documented or ticketed: "Workarounds are off policy,
fallbacks are missing policy, false guards are bad policy. We just need to surface these and
document them." A rocky path, or code in a mixed, hidden or shadow domain, is where to escalate:
"These are always where the friction is in the workflow."

## 8. Diagnostic turn (when the repo has `Diagnostics: on`)

Only when a skill got in your way, sent you wrong or was missing something: a short report in
vibes-repo ([references/diagnostics.md](references/diagnostics.md)), including anything real your
ceremony delegates flagged. A smooth task needs none. Delegates handed a skill-driven job (a
test-doctor pass, a split) do the same for theirs; commit and board passes report back to you
instead.
