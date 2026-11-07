---
name: work-loop
description: How a piece of work moves in a vibes-style repo, from ticket to final report - ticket and log, trunk or worktree, work, format/check/test, optional rework and check-in, commit everything by package, report. Use at the start of any task bigger than a quick answer, when unsure whether to stop and ask the owner, and when the user says "wrap up", "finish", "commit", "hand off" or "ship it".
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

  The repo's `AGENTS.md` may add items. Anything else: decide, record, continue. Unsure? Do it as
  a proposal (say so in the ticket) and keep going.
- A question that is not on the stop list goes in the ticket or the final report, not in a
  blocking prompt. The owner often gives direction first and reads reports later.

## Delegate the ceremony

Stay on the work. The bookkeeping is a context switch, and an agent that reads its skill fresh
does it better. Hand it off with a short brief and keep going while it runs:

| Ceremony                               | Who         | Brief                                                                |
| -------------------------------------- | ----------- | -------------------------------------------------------------------- |
| Commits                                | Haiku agent | "get everything in this repo committed using atomic conventional commits by package" (it follows `commit-everything`) |
| Tickets, board, track Now, today's log | Sonnet agent | What changed, what was decided (owner's words), what is open, which tickets (it follows `board-upkeep`) |

Use low effort for both. Run board upkeep before the commit pass when both are due, so the notes
land in the commits. Trust the delegate: its commits are marked as a commit pass and are good
enough as they are, so don't re-check them or rewrite them. Read the report for anything it says
is red or open. Small notes (one log line) you can just write.

## 1. Ticket and log

- Start from the ticket you were given, or find the one that fits (`.devnotes/board.md`, the
  track's **Now**). Anything bigger than a quick fix gets a ticket; file one if none fits. A quick
  fix needs only the log line and the commit.
- Read the track the ticket names. A track is roughly one agent's long-running lane, and its Now
  says what is in flight there. Other agents may be working in this same tree on other tracks
  right now.
- Add a line to today's log: what you are starting, on which track.

Conventions for tickets, tracks, board, log and projects: [references/devnotes.md](references/devnotes.md).

## 1a. Trunk or worktree

Pick one; say which in the log line if it is not trunk.

- **Trunk (default).** Work in the main tree on `main`. Your track and ticket are your branch.
  Other agents' files live in this tree too, so leave branch switching, stashing and resets to a
  worktree; in the main tree, `git add` and `git commit` are all you need.
- **Worktree branch** when the change is long or risky, you may want to throw it away, or it would
  break other agents mid-flight (a big move or rename):
  `git worktree add ../<repo>.<slug> -b <type>/<slug>`, then `yarn && uv sync` there. Merge back in
  step 6.
- **GitHub mode** (push, PR, CI, merge on green) only in repos whose `AGENTS.md` opts in:
  [references/github-mode.md](references/github-mode.md).

## 2. Work

- Adding, moving or splitting code: the `code-organization` skill. Toolchain, new workspaces,
  commands: the `toolchain` skill.
- Commit as you go when a piece stands on its own, or leave it all for step 6. Both are fine.
- Throwaway output goes in the repo's scratch area, never loose in the tree. A result that matters
  does not live only in scratch.

## 3. Format, check, test

Run the repo's commands (usually `yarn format`, `yarn check`, `yarn test`).

- Formatting is always safe, on any file, whoever wrote it: run it freely and keep what it does.
- Failures from your work: fix them.
- Failures in another agent's in-flight work: fix the obvious ones (format, lint, an unused import,
  a test that needs the new field) and note it in the log. If the fix needs their intent, leave it,
  note it under their track, and keep going. Their work is theirs to change; yours is to keep
  the tree moving.
- Say plainly what is red. A red that is visible gets fixed; a hidden one bites someone later.

## 4. Rework (optional)

Read your own diff the way a reviewer would: names in the domain's words, code in the package that
owns it, no leftover debugging, no shims. Use `/simplify` or `/code-review` when the change is big
enough to deserve it. A bug found is a bug fixed. Skip this for small changes.

## 5. Operator check-in (optional)

Only for the stop list, or a fork where the owner's taste decides and both paths are expensive to
undo. Ask once, briefly, with a recommendation first. Otherwise write the question into the ticket
and carry on with the recommended path.

## 6. Finish

1. **Docs.** Fix any doc the change made wrong, now; you know best what it was.
2. **Board upkeep** (Sonnet, `board-upkeep`): ticket logs, done-when, closing and filing tickets,
   board, track Now, today's log. Your brief: what changed, what was decided (with the owner's
   words), what surprised you, what is open.
3. **Commit everything** (Haiku): "get everything in this repo committed using atomic
   conventional commits by package". The whole tree, everyone's changes. Read its report.
4. **Worktree branch, if any.** In the main tree: `git merge --no-ff <type>/<slug>` (the merge
   commit keeps the atomic commits together), then `git worktree remove ../<repo>.<slug>` and
   `git branch -d <type>/<slug>`. If the merge refuses because of uncommitted files, run the
   commit pass first.
5. **Backup.** `git push` only if the repo's `AGENTS.md` says it backs up to a remote.

## 7. Final report

Self-contained, for someone reading it later in another window: what changed, how it was checked
(and anything still red), what was decided and on whose word, what is open and which ticket holds
it. Short; link the tickets rather than restating them.
