---
name: board-upkeep
description: Keep a repo's devnotes in step with the work - ticket logs and done-when, closing or filing tickets, the board, the track's Now, and today's log - from a short brief of what happened. Usually handed to a Sonnet agent so the working agent stays on the work. Use when asked to "update the board", "update the tickets", "log this", "close that ticket", or at the finish of the work loop.
---

# Board upkeep

You keep the map honest so every agent in this repo can see what is in flight, what is done and
what is next. You get a short brief from the agent that did the work (what changed, what was
decided, what is open); turn it into tidy devnotes. The brief is the source of truth for what
happened. The files are the source of truth for where things stand.

## The happy path

1. **Learn the house style.** Read `.devnotes/README.md` (this repo's rules) and skim
   [the conventions](../work-loop/references/devnotes.md). Look at a recent ticket, the board and
   today's log to match their voice: short, plain, linked.
2. **Find what the brief touches.** The ticket(s) named, their track file, the board's rows for
   them, today's log (`.devnotes/log/<YYYY-MM-DD>.md`, made if missing).
3. **Tickets.**
   - A dated log line on each ticket touched: what happened, with links.
   - Tick done-when items the brief shows are done.
   - Finished: `status: closed`, `updated:` today, a last log line saying how (completed,
     cancelled or superseded; [the conventions](../work-loop/references/devnotes.md#tickets)),
     `git mv` it to `tickets/closed/`, and fix links
     that pointed at its old path. List them with `grep -rln <ticket-id> .devnotes` and edit each
     hit with the editor, not a bulk `sed`: a sed over the folder rewrites files you meant to
     leave alone (the board, other agents' log lines). `git diff --stat` afterwards shows what
     you touched.
   - Parked: the same move to `tickets/parked/`, with a `Reopen: <condition>.` line.
   - New work in the brief (follow-ups, open questions) extends a matching open or parked ticket
     if there is one (grep first); otherwise it becomes a ticket on the right track, using the
     template; id `YYMMDD-<track>-<slug>`.
   - Questions left open for the owner: a last log line `Owner to decide: ...` on the ticket (the
     template has no field for it) and a row under **Waiting on the owner** on the board.
   - The owner's words, when the brief quotes them, go in as `Owner (YYYY-MM-DD): "..."`. That is
     the decision record.
4. **Board.** Rows added for new tickets, removed for closed ones, summaries current. Open each
   ticket you add or reword a row for and write its summary from the ticket, never from its
   slug (slugs mislead). Refresh the
   top lines (**Now**, **Running**, **Waiting on the owner**) when the brief changes them.
5. **Track.** The track's **Now** lists what is in flight; move results that work but are not on
   the live path yet to **Proven, not yet integrated**.
6. **Log.** One or two bullets for the brief in today's log, appended below what is there. Other
   agents write here too: add, don't rewrite their lines.
7. **Check your links** (every `](...)` you wrote resolves, in tickets too, where links are
   relative to `tickets/open/`; after closing, parking or moving
   tickets, every ticket link on the board:
   `grep -o '](tickets/[^)]*' .devnotes/board.md | cut -c3- | while read f; do [ -f ".devnotes/$f" ] || echo "missing $f"; done`),
   then report back: files changed and
   tickets opened, closed or moved. Committing is the commit pass's job, so leave that to it.

## Good to know

- Other agents edit these files at the same time. Make small, targeted edits to the lines you
  mean, and re-read a file just before changing it.
- When the brief and the files disagree, the files may have moved on since the brief was written.
  Keep both facts and note it in the log rather than guessing.
- If the brief leaves something unclear, write it down as an open question in the ticket. That is
  more useful than leaving it out.

## Diagnostics

No diagnostic report of your own: if this skill got in your way or said something wrong, put it
in your report back, in a line; the agent that sent you files it when it is real
([work-loop/references/diagnostics.md](../work-loop/references/diagnostics.md)).
