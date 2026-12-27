# Devnotes

How work is tracked: plain files in `.devnotes/`, next to the code, greppable by any agent. Prose,
not product code; formatters may skip the folder. No images, PDFs, binaries or datasets: only
markdown and small text receipts. Screenshots and files from the operator go in `.operator/`;
where everything else goes is the toolchain skill's `references/storage.md`. A repo's own `.devnotes/README.md` holds its
specifics (its track list, ticket template fields, local protocols) and wins where it differs.
The layout is not negotiable: a repo with an older system (`.devnotes/agents/tasks/{open,parked,done}`,
say) moves onto the one below, as a repo job. Do not declare the old paths.

```text
board.md                 open tickets at a glance, grouped by track
roadmap/README.md        milestones in order, with exit criteria (optional)
tracks/<track>.md        durable lanes of work: purpose, scope, now, proven-not-integrated, backlog
tickets/open/<id>.md     one file per ticket
tickets/closed/<id>.md   finished tickets (moved, never deleted)
tickets/parked/<id>.md   deferred by the owner, or an idea not yet scheduled
projects/<NN>-<slug>/    research and experiments: longer than a ticket
projects/<NN>-<slug>/reports/   a delegate's reports for that project: <yymmdd>-<slug>.md, data beside it
primers/                 procedures for recurring agent jobs (read before doing that job)
reports/                 agent reports: reviews, audits, diagnostics; reports/proofs/ holds receipts
notes/                   reference notes too small for a project
history/                 retired session files and old records, kept as they are
vision/<YYMMDD>-<slug>/   mood boards, mockups, wish lists from a human: inspiration, not specs (optional)
log/<YYYY-MM-DD>.md      daily notes; log/<YYYY-MM-DD>-<login>.md when several humans share the repo
```

Nothing else at the top level: no `scratch.md` (scratch is `.local/scratch/`, operator notes are
`.operator/`), no tool inputs (a prompt a tool reads lives with the tool), no extra folders.

## Tracks

A track is a durable area of work, not an agent. Several sessions can work in one tree at once
because each says on its tracks' Now what it has in flight; one session may hold several tracks,
or all of them, and that shifts as work moves. Tracks
organize work and make the in-flight state visible; they never fence it, and any agent may fix
anything.

```markdown
# Track: <name>

**Purpose:** one sentence. **Status:** active | paused | future.

## Scope

What this track owns and what it does not (and which track does).

Read first: the ADRs, contracts and docs to read before changing its code or data. Code: the
workspaces it owns. (Optional.)

## Policies

- **A standing rule work in this track lives under.** One or two lines. (Its source: an ADR, a
  contract, or the owner's words with the date.) (Optional.)

## Now

What is in flight or next, 3-6 bullets with ticket links. Older bullets move, unchanged, to
`## History` at the bottom of the file.

## Proven, not yet integrated

Results that work but are not on the live path yet, each with the ticket that integrates it.

## Backlog

Next items in order, each with a ticket.

## History

Bullets that left Now, newest first, as they were written.
```

Keep a track to a page. Detail goes in tickets and projects. **Policies** are where a decision
"that many tickets live under" goes (Tickets, below): each cites its source, and the track never
decides on its own. From `example-workbench` (2026-12-03), where agents read the track before starting.

## Tickets

Id: `YYMMDD-<track>-<slug>` (the day it was filed), e.g. `261106-repo-work-loop`.

```markdown
---
title: One line
status: open | closed | parked
track: <track>
created: YYYY-MM-DD
updated: YYYY-MM-DD
---

Why this exists and what is known. The owner's direction, quoted, when it set the scope.

## Done when

- [ ] Checkable outcome.

## Log

- YYYY-MM-DD: what happened.
```

Two optional shapes, only when they earn their lines:

- `## Not doing`, after the intro: what was cut from scope on purpose, so the next agent does not
  add it back.
- **An investigation (spike)** swaps Done when for `## Goal`, then `## Findings`, `## Fixes`
  (what landed, with commits or tickets) and `## Remaining`. It closes when Remaining is empty or
  ticketed.

- Every ticket names one track.
- **A ticket is a symptom, not a plan.** It is filed mid-snag or while translating the owner's
  intent, so it is unresearched unless research is attached. Name the diagnosis in the intro:
  missing policy, bad policy, a footgun rule, a mixed, hidden or shadow domain
  (code-organization `references/hidden-and-shadow-domains.md`), or a plain bug. Whoever picks it
  up checks that framing first, because the fix follows from it: broad and stable, never a narrow
  rule that sweeps in false positives or a workaround that hides the cause. When the framing
  changes the fix, rework the ticket (keep the intent) or close it as cancelled, then start.
- **Reuse first.** Before filing, grep the open and parked tickets for the subject
  (`grep -ril <word> .devnotes/tickets/open .devnotes/tickets/parked`) and extend a match rather
  than file a parallel ticket.
- **Parked** tickets carry a `Reopen: <condition>.` line under the intro: what brings it back.
  Reopening is the move back to `open/`.
- **Closed** tickets say how in the last log line: `Closed (completed).`, `Closed (cancelled):
  <why>.` or `Closed (superseded by [<id>](<id>.md)).`
- Opening, closing or parking a ticket updates `board.md` and the track's Now in the same commit.
- Decisions are recorded where they are made: in the ticket log, as
  `Owner (YYYY-MM-DD): "quote"` or `Decided: ...`. One that many tickets live under also goes in
  the track, or an ADR in a repo that keeps them (the optional `record-decision` skill). No proposed/accepted cycle: it is decided when it
  is written down, and revisited the same way.

## Board

One table per track, one row per open ticket, plus a few lines at the top: **Now**, **Running**
(long jobs), **Waiting on the owner** (decisions only) and **Owner's read** (closed tickets whose work is done and only wait for the owner to read them: closed, never held open for a read). Hand-edited, or generated.

**Generated** (`yarn vibes-flow board`, from `example-workbench`): the board is built from each track's
Now, the tickets' front matter and their `Owner to decide: ...` log lines, and is gitignored, so
it never conflicts on a shared branch and cannot drift. Then nobody edits it: long jobs and
owner's reads are bullets in the track's Now (`Running: ...`, `Owner's read: ...`), and the board
shows them there. A repo opts in by gitignoring `.devnotes/board.md` and saying so in its
`.devnotes/README.md`.

## Log

One file per day (per person per day when several humans share the repo: `<date>-<login>.md`;
`vibes-flow` writes its lines to the operator's file once the folder holds per-person files, and
reads every person's). Short bullets: what was
started and done (link tickets), what was decided, what surprised you, long jobs started and
finished. Agents append; they do not rewrite other agents' lines. The file is the local date you
write the line on: a task that crosses midnight logs its finish in the new day's file.

## Vision

Future-looking material from a human: a mood board, a mockup, a page sketched with an AI, a
"wouldn't it be great if". It is inspiration, not a spec; nobody has to build it as drawn. One
folder per item, `vision/<YYMMDD>-<slug>/`: the material as sent, plus a `README.md` saying who
sent it and when, what it shows, what it implies for the tracks, and the tickets taken from it.
Ideas become parked tickets with `source: vision/<folder>`; unparking one makes it real work.
Direction changes (a new track, a milestone) go through the roadmap or an ADR, not straight from
a mood board. From `example-workbench` (2026-11-07), where two humans send them.

## Projects

Research or an experiment longer than a ticket: a survey, a bake-off, a quality report. Numbered
in order. `README.md` says the question, method, result and what it means; scripts and small text
data sit next to it (images and run outputs go to `.local/` or the archive). Research code is not production code: it moves into a package, with tests, when it
earns a place.

## Moving an old layout

Sort every off-layout file first, in a ticket with an audit table (path, what it is, destination),
then move in passes. Each file goes to one of: a ticket (open or parked) if it is live work; a
package's `docs/` or repo `docs/` if it is durable knowledge; `history/` if it is a record worth
keeping as it is; deleted (or `.operator/`) if it is scratch whose content has landed somewhere.
Unsure: `history/`. Nothing is deleted before its content has landed.

Move with `git mv`, then fix the paths that name the old layout. Do not rewrite: hashed or frozen
records (JSON provenance, sha256'd policies, release manifests), and files code reads by path
(prompts, guides, fixtures). Leave them as they are and ticket the code that reads them, so a later
change points it at the new path. Old ticket statuses stay; the folder decides.
