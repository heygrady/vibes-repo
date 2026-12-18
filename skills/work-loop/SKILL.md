---
name: work-loop
description: How a piece of work moves in a vibes-style repo, from ticket to final report - ticket and log, the hot branch and repo jobs, work, format/check/test, optional rework and check-in, commit everything by package, report. Use at the start of any task bigger than a quick answer, when unsure whether to stop and ask the owner, and when the user says "wrap up", "finish", "commit", "hand off" or "ship it".
---

# Work loop

This skill owns the **work loop** for vibes-style repos: how a task moves from ticket and log to
final report, who decides what, and which ceremony is delegated. Seven steps, light on purpose: it
exists so every session follows one light, predictable path, intent is written down, the tree ends
up formatted, checked and committed, and the next agent can pick up from the files alone. Nobody
signs off on anything.

- **Sub-domains:** [choices.md](references/choices.md) (repo defaults and opt-ins),
  [devnotes.md](references/devnotes.md) (tickets, tracks, board, log),
  [hot-branch.md](references/hot-branch.md) (shared-branch coordination, repo/heavy-local jobs),
  [github-mode.md](references/github-mode.md) (PRs, CI, release ceremony),
  [worktree.md](references/worktree.md) (exceptional worktrees and portability check),
  [processes.md](references/processes.md) (reaping spawned pools/servers and orphans),
  [resources.md](references/resources.md) (memory, disk, CPU/GPU planning),
  [triage.md](references/triage.md) (when a check or test is red),
  [diagnostics.md](references/diagnostics.md) (reporting skill gaps).
- **Neighbours:** [delegate](../delegate/SKILL.md) (subagent briefs and reports),
  [cross-repo](../cross-repo/SKILL.md) (work spanning repos),
  [code-organization](../code-organization/SKILL.md) (moving or splitting code),
  [toolchain](../toolchain/SKILL.md) (commands, workspaces, `.operator/`),
  [test-doctor](../test-doctor/SKILL.md) (test policy and slow/e2e gates),
  [board-upkeep](../board-upkeep/SKILL.md) and [commit-everything](../commit-everything/SKILL.md)
  (finish ceremony), [publish](../publish/SKILL.md) (releases).

## Approval

- **Work is approved by default.** Write the intent down (ticket, log line, commit message), then
  do it.
- **The owner's word is the strongest approval there is, however softly it is put.** "Probably
  X", "lean toward Y", "let's try Z" is a decision. Act on it and record it with the quote and the
  date.
- **Improvements, not laws.** Any recorded decision can be revisited when there is a reason; write
  the new direction next to the old one rather than arguing in chat.
- **Fix what you hold.** Fix bugs you find while you are thinking about it; do not punt at a
  domain boundary or stop to ask when ownership is unclear (take the default answer and define the
  default outcome; [references/hot-branch.md](references/hot-branch.md)).
- **Stop and ask only for the stop list:**
  - money: anything billable, new paid plans;
  - data that cannot be rebuilt: deleting or overwriting originals, archives, other people's data;
  - shared resources other repos or agents depend on (a shared GPU, a corpus another repo owns),
    following the repo's protocol for them;
  - credentials and access;
  - outward-facing actions the repo has not opted into (publishing, posting, pushing somewhere new).

  The repo's `AGENTS.md` may add items. The disk floor (machine-wide: `disk-upkeep`) and a floor
  a repo adds (a memory budget) are limits, not stop items, unless the repo says so: keep under it
  and record that. Anything else: decide, record, continue. Unsure? Do it as a proposal (say so
  in the ticket) and keep going.
- **What a repo declares** (defaults turned off, opt-ins taken, and where each is written): read
  [references/choices.md](references/choices.md) when checking repo-specific rules.
- A question that is not on the stop list goes in the ticket or the final report, not in a
  blocking prompt. The owner often gives direction first and reads reports later.

## Delegate the ceremony

Delegating in general (the brief, the red, yellow and green report, what to read and what to
trust): [delegate](../delegate/SKILL.md). Stay on the work. The bookkeeping is a context switch, and
an agent that reads its skill fresh does it better. Hand it off with a short brief and keep going
while it runs:

| Ceremony                               | Who          | Brief                                                                                                    |
| -------------------------------------- | ------------ | -------------------------------------------------------------------------------------------------------- |
| Commits                                | Low-low agent | "Use the commit-everything skill to get everything committed using atomic conventional commits by package" |
| Tickets, board, track Now, today's log | Mid-low agent | What changed, what was decided (owner's words), what is open, which tickets (it follows `board-upkeep`)   |

Each repo you touched gets its own commit pass, from that repo's root. Put in the brief any fact
the delegate cannot see in the files (a re-ingest you ran, a count): low-effort delegates do what
the brief says; use low effort for both. Board upkeep goes before the commit pass, so the notes
land in the commits. Trust the delegate: its commits are good as they are, so don't re-check or
rewrite them; read its report for anything red or open. Small notes you can write. Ask a delegate
for results as data files (TSV, JSON): harnesses may refuse a subagent writing a `.md`. **Nobody
merges by hand**: in GitHub mode a delegate runs `vibes-flow ceremony`, which lands the PR in code
(`land`). Outside it the ceremony goes through too, unless the repo sets `publish.checkpoint`: then it stops ready to merge and the session the owner approves in runs `--merge`.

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
  (`toolchain` skill, `references/storage.md`, "The operator's folder").
- **Work that spans repos** (a package from another repo, a change it needs): the owner repo
  holds the ticket and the consumer a pointer; each repo touched gets its own log line, board
  and commit pass (`cross-repo` skill).

Conventions for tickets, tracks, board, log and projects: read
[references/devnotes.md](references/devnotes.md) when filing or updating devnotes.

## 1a. The hot branch

Everyone works on the **hot branch**: the feature-branch hot branch (`<type>/<slug>`,
`vibes-flow branch`) checked out in the main tree, with `main` moving only by merge. Use
`git add` and `git commit` only—never switch, stash or reset. When a task starts in a shared tree,
run `yarn vibes-flow status` first: a `lock:` line is another session's release ceremony, so make
no edits until it ends (the lock stops commits, not edits; an edit during a ceremony is swept into
it or lost). **Others' dirty files are normal:** leave uncommitted work alone unless you are fixing a bug or red
check you found or running formatting; coordinate only on a hot file actively being edited right now
or around ceremonies and big jobs. A whole-tree commit pass may commit them, and that is fine,
unless the package is declared. To keep yours out while it waits (a pin, a long job):
`vibes-flow working <package> --for 2h "<ticket>: <why>"`; later commit it with `--paths` and
end it with `working <package> --done`. In Rex (`REX_BLOCK` set), inspect other sessions read-only
with `rex block ls` and `rex capture` — never type into another pane
([references/hot-branch.md](references/hot-branch.md)). Read
[references/hot-branch.md](references/hot-branch.md) when coordinating on the shared branch,
expecting files to move under you, or scheduling a repo or heavy-local job; read
[references/worktree.md](references/worktree.md) when a change cannot land in small green passes;
read [references/github-mode.md](references/github-mode.md) when working in a GitHub-mode repo.

## 2. Work

- Adding, moving or splitting code: `code-organization` skill. Toolchain, new workspaces, commands:
  `toolchain` skill.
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
  it; on a leased GPU worker, using most of the memory is fine: read
  [references/resources.md](references/resources.md) before any heavy or GPU job.
- Commit as you go when a piece stands on its own, or leave it all for step 6. Both are fine.
- Throwaway output goes in the repo's scratch area, never loose in the tree. A result that matters
  does not live only in scratch.
- Edit files with the editor tool, not `sed -i`: BSD sed on macOS needs `-i ''`, and a failed
  `sed` in an `&&` chain silently skips everything after it.

## 3. Format, check, test

Run the repo's commands: `yarn fmt`, `yarn check`, `yarn test` (`toolchain` skill, Root commands;
a legacy Deno-first repo has the same names as `deno task`s until it migrates). While editing, run
the focused test instead.

- **Formatting is a repo contract:** `yarn fmt` (and other repo formatters) is always safe to run
  and commit, including in files other agents touched; never a blocker
  ([references/triage.md](references/triage.md)).
- **Something red, anyone's: fix it or hand it to a subagent.** Do not interrupt another session
  for a red test or check you found; one log line if it was someone else's.
- **Hot file** (another agent is editing it right now, or a live job loads it): ticket it on that
  track's Now so its agent picks it up at its board ceremony, and move on. No watchers.
- **Broken for real**: raise the alarm. File a ticket on the owning track, then stop and tell the
  operator, with a message they can pass to that track's agent.
- Read [references/triage.md](references/triage.md) when something is red for details and the
  message template. Say plainly what is red; a visible red gets fixed, a hidden one bites someone
  later.

## 4. Rework and domain check (optional)

Read your own diff the way a reviewer would: names in the domain's words, code in the package that
owns it, no leftover debugging, no shims. Use `/simplify` or `/code-review` when the change is big
enough to deserve it. A bug found is a bug fixed. After a milestone — or before the next ticket in
a multi-step sequence — do a quick mixed, hidden and shadow domain check (`code-organization`
`references/hidden-and-shadow-domains.md`): if the work exposed a compromise, undeclared coupling
or missing shared contract, ticket it and adjust the plan order before building on top of it. Skip
this for small changes.

## 5. Operator check-in (optional)

Only for the stop list, or a fork where the owner's taste decides and both paths are expensive to
undo. Ask once, briefly, with a recommendation first. Otherwise write the question into the ticket
and carry on with the recommended path.

## 6. Finish

1. **Docs.** Fix any doc the change made wrong, now; you know best what it was. Behavior you
   added or changed gets its words in the package's `docs/` (the spec the tests check).
2. **Test doctor** for the tests you added or changed: `test-doctor` skill, yourself for a file
   or two, or a mid-low agent ("Use the test-doctor skill on `<package>`"). Every test has a design
   goal the docs state; nothing slow, redundant or asserting nothing. Packages with slow tests get
   the slow gate, and apps you changed that have e2e tests get the e2e gate (`test-doctor` skill,
   Tiers), each through a delegate that reports a summary.
3. **Leftovers** (a default): stop what your session started, then kill this repo's orphans by
   the orphan test, and log one line ([references/processes.md](references/processes.md)).
4. **Board upkeep** (mid-low agent, `board-upkeep`): ticket logs, done-when, closing and filing tickets,
   board, track Now, today's log. Your brief: what changed, what was decided (with the owner's
   words), what surprised you, what is open.
5. **Commit everything** (low-low agent): "Use the commit-everything skill to get everything committed
   using atomic conventional commits by package". The whole tree, everyone's changes. With
   `vibes-flow` linked the skill runs `vibes-flow commit --plan` and `--apply` (the agent only
   writes the messages).
6. **Worktree branch, if any.** Merge and remove it per [references/worktree.md](references/worktree.md).
7. **Publish, when the owner says something is ready to release** (a model, a corpus version, a
   package another repo pins): `publish` skill, after the commit pass; in GitHub mode with
   `vibes-flow`, `yarn vibes-flow ceremony` (it versions on the PR and lands it; CI tags and publishes
   on the merge). Outside GitHub mode most finishes skip this (`publish` skill, When).
8. **Backup** (opt-in). Nothing to run where the commit pass pushes: `vibes-flow commit --apply`
   already pushes HEAD with tags when the repo opts in (`vibes.json` `publish.push` or GitHub
   mode), and never to `main`. A bare `git push --follow-tags` (never to `main`: the pre-push
   hook refuses it) is for a repo whose `AGENTS.md` says it backs up to a remote and that has not
   linked `vibes-flow`. Links to other repos may ride on a hot branch; a repo with collaborators or
   GitHub workflows keeps them off `main` (`cross-repo` skill).

## 7. Final report

Self-contained, for someone reading it later in another window. **Lead with red and surprises**;
green gets a line. Then what changed, what was decided and on whose word, what is open and which
ticket holds it. Short; link the tickets rather than restating them.

Name the friction, each with where it is now documented or ticketed: workarounds are off policy,
fallbacks are missing policy, and false guards are bad policy; surface and document them. Escalate a
rocky path or code in a mixed, hidden or shadow domain.

## 8. Diagnostic turn (when the repo has `Diagnostics: on`)

Only when a skill got in your way, sent you wrong or was missing something: a short report in
vibes-repo ([references/diagnostics.md](references/diagnostics.md)), including anything real your
ceremony delegates flagged. A smooth task needs none. Delegates handed a skill-driven job (a
test-doctor pass, a split) do the same for theirs; commit and board passes report back to you
instead.
