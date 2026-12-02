---
name: doc-rework
description: Rework a Markdown document that grew organically (a skill, a reference, a policy page, an AGENTS.md) so it is easier to comprehend, better organized and easier to edit next time, without losing a rule - diagnose it against the document policy (contradictions, redundancy, mixed purposes, buried path, incident stories as rules), agree a new outline before any prose, rewrite to the outline, audit against a fact ledger, and prove the result with a comprehension test and a placement test. Other vendors' agents do the reading and writing (hydrogen writes, terra audits) and a small Claude manager decides. Use when asked to "clean up", "polish", "reorganize", "reorganize a skill", "rework" or "de-bloat" a document or a folder of them, when a document has grown messy, repeats itself, causes context overload or contradicts another, or when asked to "use hydrogen to rewrite".
---

# Rework a document

This skill owns the **document-rework rig**: how to reorganize a grown Markdown document so a
reader with a task can find their answer, act on it correctly, and extend it without making it
worse. **Compression is not a numeric target, but trimming bloat is part of the job.** Never hit
a word count by joining lines or writing in shorthand; instead, actively cut duplicates, chat or
history noise, and low-value detail so load-bearing rules stand out.

- **Document policy (domains, hierarchy, length, router duty):** [docs/documents.md](../../docs/documents.md) — read it first.
- **Worker sandboxes and launch rules:** [agent-workers](../agent-workers/SKILL.md) — consult when briefing or troubleshooting a worker.
- **Oversight and reporting:** [delegate](../delegate/SKILL.md) — consult when writing briefs or reading worker reports.

The workers are other vendors' agents, so the reading and writing spend their quota and Claude
is spent on decisions.

## Who does what

| Role    | Who              | Does                                                                     |
| ------- | ---------------- | ------------------------------------------------------------------------ |
| Writer  | `hydrogen`       | The survey, the outline, the rewrite, the second pass on findings        |
| Auditor | `terra`          | The ledger, the diagnosis, the audits, the reader tests                  |
| Manager | Claude (Sonnet)  | Briefs, approving the outline and drop rules, deciding disputed drops, reporting |
| Lead    | the main session | Chooses files, settles contradictions, reads, installs, formats, commits |

`sol` cannot manage: a sandboxed Codex worker cannot launch workers. Oversight follows [delegate](../delegate/SKILL.md): every worker and the
manager report red, yellow and green with pointers, and nobody above reads behind a green. The
writer and the auditor are different vendors on purpose: neither checks its own work. A reader
test always uses a fresh conversation, so the reader knows only the text in front of it.

## Where it runs

Run the rig from the `football-scans` root (home base; its `.agents/` sandbox lists
`~/projects/vibes-repo` and `~/projects/vibes-model` as writable for workers, `.git` closed).
`rig-core` is not linked into `vibes-repo` (that would be a circular dependency).

- The scripted parts are in [scripts/rig.py](scripts/rig.py): `drive <slug> <path-under-skills>`
  runs the whole loop for one document (briefs, turn order, threads), `install <slug>` copies the
  candidates live and lists inbound mentions and broken links, `lost <slug>` lists text of the
  original that is in no candidate. Set `REWORK_SCRATCH` (default `.local/work/doc-rework/`).
  Run `drive` in the background (`run_in_background`) and wait with one until-loop on its log; do not
  poll. Several documents at once are fine (each its own slug), but not two of one skill's files
  that move facts between them.
- By hand: `uv run --no-sync python -m rig_core.worker <hydrogen|terra> --brief <file> --out <file>
[--thread <id>] --minutes 480 --detach`. Pass `--minutes 480` yourself: a repo that pins an older
  rig-core still defaults a detached turn to 60 minutes, and a short limit kills a working turn.
- Briefs and results live in `.local/work/<scratch>/` with an `asset.json`.
- Workers write candidates in scratch, never the live file (a linked skill is live in other repos
  the moment it changes). The lead installs after reading (or the manager when the lead's brief
  says so); the lead commits (a worker and the manager never commit).

## Sizes

- **A fix** (a contradiction, a stale statement, a wrong path): no loop. The lead verifies it
  against the files, decides which side is true, and gives the writer the decision with "the
  smallest edit, change nothing else, show the diff and the search that proves nothing still
  disagrees". The lead reads the diff.
- **A rework** (one document reorganized): the loop below.
- **A folder**: the survey first, then fixes, then reworks one document at a time, worst first.

## The survey (a folder, once)

One writer turn, read-only, over every Markdown file: per file its purpose, its kind under the
policy, and which kinds of damage it has; then every place two files disagree, with line numbers;
every fact that has two homes across files; and the files to rework first. The lead verifies each
claimed contradiction and settles it before any rework: a rework of two files that disagree keeps
the disagreement, more neatly.

## The loop (one document)

Work in a scratch folder, one per document. **One job per auditor turn**: a ledger turn, an audit
turn and a re-audit turn, in one conversation (a whole-document ledger-plus-audit brief never
finished; separate turns take seconds). The ledger and the outline-and-rewrite do not depend on each
other and run together. `scripts/rig.py drive` does steps 1 to 8 below except the manager's decisions.

1. **Ledger.** The auditor lists every fact in the original as numbered items with line ranges:
   rules, thresholds, names, commands, pointers, definitions, and reasons a rule depends on. For
   a document with hard numbers the writer makes a second list independently and a script merges
   them, because one list alone misses items. Tag each item as `load-bearing` (rule, threshold,
   command, contract, open decision), `duplicate` (restates another item), or `droppable`
   (`rationale-only`, chat/session noise, superseded claim, or low-value detail).
2. **Diagnosis**, by the auditor, against the document policy:
   - the document's domain in one sentence, what is mixed in from another owner, topics hidden
     under one heading, and sub-domains distinct enough to move out;
   - hierarchy placement and promotion (does a section belong in `references/*.md`, a reference
     in `references/<domain>/README.md`, or a folder in its own skill or doc?);
   - length policy (line count against the 200/300/500 thresholds) and router duty (does it state
     its domain, why it exists, what it teaches, and route to sub-domains and neighbours?);
   - items stated more than once, contradictions, mixed purposes, steps buried in reasons,
     incidents and quotes standing in for rules, misplaced facts, and terms used two ways.
     Counts and line numbers. This is the "before" measure.
3. **Questions.** The auditor writes the reader tests from the ledger, before any rewrite: about
   15 comprehension questions with answers (hard facts and "what do I do when" cases) and about
   5 placement probes (a plausible new fact; where does it go?). A fresh auditor conversation
   takes both on the original. That score is the baseline.
4. **Outline**, by the writer: the new structure with no prose. Each section's one topic, the
   ledger items that go in it, the items that move to another file and where, the items it
   proposes to drop (grouped by kind for `duplicate` and `droppable` items; individually with a
   reason for any `load-bearing` item). The manager approves or corrects the outline. Most of the
   value of a rework is decided here, and an outline is cheap to change.
5. **Rewrite to the outline**, by the writer, under the policy's rules and its protected list.
6. **Audit**, by the auditor: each ledger item is `kept`, `changed` (the meaning moved), `moved`
   (to a named home; check the home holds it), `trimmed` (pre-approved `duplicate`, `droppable`, or
   `rationale-only` removal), or `dropped` (unexpected or `load-bearing` loss), plus anything
   `invented` or still `repeated`. Changed numbers are listed first. The auditor also checks
   **domain policy followed** (hierarchy, length, router duty, lean prose, and skill standard if a
   skill) as a verdict, not only "no fact lost".
7. **Decide**, by the manager: each `changed`, `dropped`, or `repeated` item (and any disputed
   trim) is `restore`, `trim`, `fine` or `lead`.
8. **Second pass and re-audit:** the writer (`hydrogen`) makes a second pass on the auditor's
   findings (both accidental losses and remaining `repeated` or low-value bloat), and the auditor
   re-audits, each in its own conversation, at most three rounds. On the re-audit the auditor also
   re-reads its own first verdicts.
9. **Reader tests on the result** (steps 3 and this one are for a rework the audit cannot judge, a
   policy page for example; skipped in routine skill splits, where the audit, `scripts/rig.py lost`
   and the link check caught every real problem): a fresh auditor conversation takes the same
   questions and probes with only the new text, and the manager compares with the baseline.
10. **Report and install.** The manager reports, red first, and installs only when the lead's
    brief says so (`rig.py install`, then format, check and commit by skill). Inbound links that
    point at a moved heading are fixed from the script's list, not from the writer's, which
    misses them. A candidate that reads worse is not installed, whatever the audit says. Growth
    alone is no reason to refuse one: the report says what the new lines are and whether each
    earns its place, and the lead decides.

## Skill standard

A reworked skill must also meet the
[skill-creator standard](https://github.com/anthropics/skills/blob/main/skills/skill-creator/SKILL.md):

- Frontmatter `name` and `description`: the description carries what it does AND all "when to
  use" triggers (not in the body).
- Body under budget: under 200 lines in this repo (500 lines is the skill-creator's ideal maximum,
  not a hard ceiling); near the limit, add a layer of hierarchy with pointers.
- References linked from `SKILL.md` with guidance on when to read each; a reference over 300
  lines gets a table of contents; multi-domain skills split references by variant.
- Imperative form, lean (remove what does not pull its weight), explain why instead of shouting
  rules, and define output formats.

## Judging the result

The policy is provisional and so is this skill: no measure is a gate yet. The report gives the
measures, and the lead decides, having read the new document:

- the mixed, hidden and shadow domains found, before and after, and where each sub-domain went;
- comprehension and placement, before and after;
- every load-bearing ledger item kept, moved to a home that holds it, or dropped on purpose, with duplicates and low-value noise trimmed;
- whether the lead would rather edit the new one.

A rework that passes the audit and reads worse is not installed. After each rework, say in the
report which step or measure earned its cost and which did not: that is how this skill is tuned.

## What goes wrong

- **Aiming at length.** See the top. The brief never names a line or word target.
- **Freezing the text.** A brief that forbids changing definitions or wording gets a reorder, not
  a rework: the unclear definitions stay unclear. Let meanings change and have the writer list
  each change (old, new, how old data maps), so what moved is visible instead of frozen.
- **A router that moves little (or a rework that grows the file).** Usually two causes: the writer
  adds a router and moves little, or keeps every redundant/low-value item for fear of `dropped`
  findings. After the first pass compare line counts; if still over its aim, give a seam ruling
  (what moves out) and a trim ruling (what duplicates or low-value detail to cut) in the second pass.
- **Believing an audit's "contradiction".** Read the original before ruling: an inherited
  contradiction the auditor reports is sometimes a misreading, and a ruling built on it changes a
  rule. Rule from the text, never from the finding.
- **Dated quotes and incidents.** Dropping them is fine when the rule stays (policy rule 4); the
  auditor tags them `rationale-only` and the manager lists the kinds in the report.
- **Rewriting before outlining.** The writer tidies sentences and keeps the old structure, which
  was the problem.
- **Moves that are never applied.** A fact "moved to the reference" exists nowhere until the
  lead edits the reference; the audit checks the home.
- **The auditor counts every lost reason as a change.** Ask for `rationale-only` apart.
- **The manager costs more than the workers.** Scripts take the merge, the counts, the sample
  and the correction brief; the manager reads reports, verdicts and the outline, not documents,
  and does not poll its workers.

## Report format

```text
Document: <path> (<kind>)
Diagnosis before -> after: repeated n -> n, contradictions n -> n, mixed sections n -> n, misplaced n -> n
Comprehension: before k/15, after k/15 (newly wrong: <list or none>); placement: before k/5, after k/5
Ledger: N items; kept a, changed b, moved c (<homes>), trimmed d (<kinds>), dropped e, invented f, repeated g
Restored: N; trimmed/dropped on purpose: N (<kinds>); for the lead: <items>
Size, for the record: <lines> -> <lines> lines, <words> -> <words> words
Turns: writer n, auditor n; quota before -> after per vendor; manager's Claude share
```
