---
title: "Flow: take sub-steps out of the agent's view, hand back at checkpoints and surprises"
status: closed
track: workflow
created: 2026-11-09
updated: 2026-12-04
---

Owner, 2026-11-09: "take unneccessary sub-steps out of the llm's perview; but surface check-box
level progress and statuses; hand back to the llm at the natural checkpoints where we need to spot
check and decide; hand back to the llm when there are errors or gate failures or other surprises."
"Finding the balance is key."

Evidence: the dogfood run of the release ceremony that shipped PR #22 (code-rules 0.2.0, flow
0.2.0, pkg-doctor 0.9.0). The ceremony itself took one main-session turn and 1m58s with no
babysitting (pin, gates, three versions and tags, PR, CI wait, merge, cleanup, release no-ops). All
the cost came before it:
- two subagent runs refused by auto mode, with about 2 Haiku turns each;
- a dirty-tree refusal that left a stray announce commit behind;
- a commit plan round trip through hand-edited JSON (two applies).

Findings F1-F8 are from the coordinator's effort log (scratchpad, 2026-11-09). Each one is filed
under one of three classes:
- **tool-owns:** the tool does it and only reports a line;
- **checkpoint:** the tool stops on purpose and hands back for a decision;
- **surprise:** the tool stops on an error and hands back with what is needed to decide.

## Changes, ranked by agent turns saved

| # | Finding | Class | Concrete change | Turns saved |
| - | ------- | ----- | --------------- | ----------- |
| 1 | F4 commit plan round trip | tool-owns + checkpoint | Messages without hand-edited JSON. `commit --plan` proposes a header stub per group (`<type>(<scope>): `, from the group's type and folder). `commit --apply <plan> --message <group>=<header>` (repeatable), or `--messages <file>` (one `group: header` per line), fills them in. Headers are checked at plan time: conventional, and 72 characters or less. `--apply` validates every group before the first commit, so it never stops halfway. The messages remain the agent's one decision (the checkpoint) | 1-2 per commit pass, every finish |
| 2 | F1, F6, F8 approval locality | checkpoint | The merge is the main session's checkpoint. Auto mode judges an action against its own conversation, so a subagent cannot inherit the owner's "yes, publish", and an allow rule does not change that (F6). Split it: `ceremony` runs announce through wait, then stops with `ready to merge: PR #n green` and the checklist. `ceremony --merge` (the finish, release and next steps) runs in the main session. The work-loop and publish skills say who runs which half, and the adoption checklist says that auto mode cannot delegate the merge | 4-5 per delegated ceremony (two denied attempts plus coordination) |
| 3 | F2 order | surprise | Check every precondition before the announce: `on-main`, `ceremony-state`, `dirty-tree`, unpushed commits, open holds, `gh` auth, hot links that cannot pin. Nothing is written or committed until they all pass. A rerun after a refusal finds no stray announce commit | 1-2 per refusal (the cleanup of the announce commit) |
| 4 | F5 dirty tree from parallel agents | surprise | When `dirty-tree` refuses, it names the dirty paths grouped by workspace, plus the owner of each where it can be read: the open BRANCH OPEN line, or an open ticket or today's log line naming the path. A path with no owner is listed as unclaimed. The same list goes in `status`. The coordinator then tells the right agent to commit or hold instead of hunting for it | 1-3 per collision |
| 5 | Resumability (exists) | tool-owns | Resume already works from `.git/vibes-flow-ceremony.json`. Surface it: every stop, and `vibes-flow status`, prints the steps as check boxes (`[x] announce [x] clean ... [ ] merge`) with the next command. The split in #2 resumes through the same record | 1 per resume (no reading `docs/run.md` to find where it stopped) |
| 6 | F3 help text | tool-owns | gunshi treats a `no-X` key as the negation of `X`, so the help shows X's description: `--no-push` reads "push" and `--no-version` reads "Display this version", clashing with the built-in `-v`. Declare `push` as a negatable boolean with a real description and read `values.push === false`. Rename the version switch (for example `--skip-version`), because `version` is gunshi's own flag. Add a test that the help has no line copied from another flag | 1 (a docs read to learn the flag) |
| 7 | F7 done line left on main | tool-owns | The `RELEASE CEREMONY done` line stays uncommitted on main for the next branch to carry. That works, but `git status` on main looks dirty. `status` reports it as `carried: done line (expected)`, not as dirt, and `dirty-tree` ignores exactly that one line | 1 (confusion on the next run) |
| 8 | Domain ceremony steps | tool-owns (per domain) | Owner: each domain repo owns its intrinsic ceremonies (vibes-model's HF publish, for example). The ceremony's release step runs the brand steps that `vibes.json` declares, each one run or an explicit no-op, through the brand extension point ([261109-standards-brand-extension-point](261109-standards-brand-extension-point.md)). flow does not learn any domain | manual steps per domain release |

Out of flow's scope, noted:
- The Haiku pass found a ticket marked parked but sitting in `tickets/open/` with no Reopen line. That is a devnotes check for board-upkeep, not a flow change.
- `git mv` fails on untracked files; plain `mv` is fine.

## Done when

- [x] #1, #3, #4, #6, #7 landed, each test-first (flow tests use temp repos and a stub `gh`); `docs/run.md` updated.
- [x] #2 and #5 (owner approved 2026-11-09).
- [x] #8 moved to [261109-standards-brand-extension-point](261109-standards-brand-extension-point.md) (2026-12-04): the mechanism exists (publish `brand-release.ts` ends each stage with the brands' steps); what is left is a brand declaring real steps, which that ticket's box 3 owns.
- [x] work-loop, publish and the adoption checklist say the main session runs the merge (#2): a skill change, so read the open reports that name those skills first.
- [x] One ceremony run delegated end to end, with only the merge in the main session, and its turns logged against this run's. (Moot, 2026-12-04: the default checkpoint was removed (PR #188), so the ceremony goes through in one command and the merge waits for the required check (PR #174); there is no split half to measure.)

## Log

- 2026-11-09: filed from the ceremony dogfood (PR #22) effort log, F1-F8. Not started.
- 2026-11-09: #1, #3, #4, #6, #7 done (Opus dev agent), fast tests only, with flow `docs/run.md` and commit-everything steps 1-3 updated:
  - **#1:** groups carry a `stub` (`<type>(<scope>): `); `commit --apply` takes `--message <group>=<message>` (by id, or by scope when it is unique), `--trailer` and `--check`, which checks every message (the 72-character check names the length) and commits nothing (`features/commit/messages.ts`).
  - **#3:** before anything is written, the ceremony refuses a dirty tree, and again on every rerun until the merge; on a fresh start it also refuses an open hold. A refused start leaves no announce commit and no record. Not done: a `gh` auth precheck (the test stub has no `auth`; a missing `gh` still fails at the pr step), and a pin dry run.
  - **#4:** `dirty-tree` and `status` list the dirty paths by commit group, with the open tickets that name them, or `unclaimed` (`features/finish/dirty.ts`).
  - **#6:** `commit --push`/`--no-push` is a negatable flag with real help. `ceremony --skip-version` replaces `--no-version`, which still works as a hidden alias; skills that name `--no-version` (work-loop `references/github-mode.md`) still work, and should move to `--skip-version` on their next edit.
  - **#7:** on `main`, a day file whose only change is the done line is reported as `carried:` and not counted as dirty.
- 2026-11-09: commit pass with the new flags (Haiku): 5 commands, no JSON edit, `--check` then `--apply`, 4 commits. Release of items 1, 3, 4, 6, 7: one command from the main session, 2m12s, flow@0.3.0, PR #23. Follow-ups: the push line says why it pushed (the opt-in key or `--push`); item 4's owner matching lets a ticket that names a folder claim the files under it (today every path shows "(unclaimed)").
- 2026-11-09: follow-ups done (Opus dev agent), test-first:
  - The push line now says which setting decided it: `pushed HEAD with tags (vibes.json publish.prs (GitHub mode))`, `not pushed (no vibes.json)`, `--push` or `--no-push` (`pushDecision` in `features/commit/plan.ts`; `pushWhy` in the result).
  - Owner matching: a ticket claims a path by naming it, or a folder above it with at least two segments (`packages/flow`). The most specific claim wins, a ticket file claims itself, and a name counts only as a whole path (`packages/ab` is not `packages/a`).
- 2026-11-09, owner: item 2 "Sure. That's sensible."; item 5 "I guess so. Seems sensible". Both approved; building on feat/flow-merge-checkpoint.
- 2026-11-09: #2 and #5 done (Opus dev agent), test-first (`tests/features/ceremony/checkpoint.test.ts`; shared setup moved to `work.ts`):
  - `vibes-flow ceremony` now stops at the ready-to-merge checkpoint after the CI wait (exit 0, a `ready to merge` line naming `--merge`). `ceremony --merge` runs finish, release and `--next`, and is refused before the checkpoint. `--through` runs all of it in one go. A `--next` from the first half is kept for the merge, and both halves resume from the record.
  - `finish` refuses `ceremony-state` while a ceremony record is open for the branch, pointing at `--merge`.
  - Progress: `progressLines` in `features/ceremony/progress.ts`, which now owns `STEPS`, prints `[x]`/`[ ]` with the next command on the first open step. It shows at the checkpoint, at the end, before every refusal (stderr), and in `status` (`ceremony` in the report).
  - Library: `CeremonyOptions.mode` and `CeremonyResult.merged`/`checkpoint`.
  - Docs and skills: flow `docs/run.md` and README; work-loop `SKILL.md` (delegation line and step 6, 199 lines), `references/github-mode.md` (commands, the release ceremony, main-session paragraph); repo-create `references/adopting.md`; publish `SKILL.md`.
- 2026-12-03: from the reports sweep (`261116-football-scans-ceremony-dirty-tree-live-agents`):
  with two live agents on the shared branch, the ceremony's dirty-tree check refused three times
  (each commit pass cleared the tree, the other session wrote again); it landed after a hand-asked
  write pause. github-mode.md already makes the RELEASE CEREMONY line a write hold ("no new edits
  on the branch until the done line"). Still open here (checkpoint class): the ceremony writes its
  line first, then waits (bounded, about two minutes) for a still tree, and on giving up names the
  dirty files and their mtimes so the lead knows which session to ask. Same report: the commit
  hooks' over-budget line could name the slow test and its package (`commit --plan` already lists
  slow tests; git-hooks' summary does not).
- 2026-12-03: #7 now fixed at the source (owner: "That is definitely a bug that has been snagging
  people. Can we fix it? Why leave this loose end after every ceremony?"). The done line goes
  into the PR: right before the merge (`land`, `finish`) the ceremony commits
  `- RELEASE CEREMONY done: <branch> -> main (PR #N).` on the branch
  (`docs(devnotes): RELEASE CEREMONY done <branch>`), pushes, then merges; a failed merge reverts
  that commit and pushes the revert. Nothing is written on `main`, so it is clean after every
  ceremony (`src/features/finish/done-commit.ts`). The version PR number moved from the log to
  `land`'s output. The announce and `--next` commits now stage the file `appendLine` wrote, so
  per-person logs (`<date>-<login>.md`) work (the 2026-12-03 stock-vibes report). `carried:`
  stays for logs from older versions, now per-person names too.
- 2026-12-04: checked for the git-practices fold (owner, "Yes"). Not only the brand item is left, so it stays open (not folded into the burndown): #8 moved to the brand ticket; still open here: the delegated-end-to-end ceremony measurement (last box), the ceremony's bounded wait for a still tree that names dirty files with mtimes (2026-12-03 entry; no `mtime` in `packages/flow/src`), and the commit hooks' over-budget line naming the slow test.
- 2026-12-04: triage 2. The last box is moot (above). Of the 2026-12-03 leftovers: the bounded wait for a still tree is overtaken by shared-tree holds and the ceremony lock (PR #157, #135: the write hold is enforced, not asked for); flow now commits its own log lines (PR #164). One item stays, size S: the commit hooks' over-budget line should name the slow test and its package (`packages/git-hooks/src/summary.ts` line 39 still only says "speed up the slow tests"; `commit --plan` already lists slow tests). Next step: have `summary.ts` print the slowest test and package from the log it already writes; then close this ticket.
- 2026-12-04: the last item done on `chore/burndown-smalls`: the hooks' over-budget line for the `test` gate now adds "slowest at the last plan: <test>: <s>; ..." (three at most, each cut to 90 characters, the repo-relative test path leading so the package shows). A killed run writes no per-test report and vitest prints none under an agent, so the source is the commit pass's: `vibes-flow commit --plan` records its measured slow list (`recordSlowTests`, `.git/vibes-hooks/slow-tests.json`) and `summarize` reads it. Test: `git-hooks/tests/summary.test.ts`. Closed.
