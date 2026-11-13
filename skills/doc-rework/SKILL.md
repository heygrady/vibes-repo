---
name: doc-rework
description: Rework a Markdown document that grew organically (a skill, a reference, a policy page, an AGENTS.md) so it is easier to comprehend, better organized and easier to edit next time, without losing a rule - diagnose it against the document policy (contradictions, redundancy, mixed purposes, buried path, incident stories as rules), agree a new outline before any prose, rewrite to the outline, audit against a fact ledger, and prove the result with a comprehension test and a placement test. Other vendors' agents do the reading and writing (hydrogen writes, terra audits) and a small Claude manager decides. Use when asked to "clean up", "polish", "reorganize", "rework" or "de-bloat" a document or a folder of them, when a document has grown messy, repeats itself or contradicts another, or when asked to "use hydrogen to rewrite".
---

# Rework a document

The goal is a document that a reader with a task can find their answer in, act on correctly, and
extend without making it worse. That is the document policy,
[docs/documents.md](../../docs/documents.md): read it first; this skill is how to get a grown
document there. **Shorter is not the goal.** Words and lines are reported and never targeted: a
rewrite asked to be shorter joins lines and writes in shorthand, and is worse.

The workers are other vendors' agents ([agent-workers](../agent-workers/SKILL.md)), so the reading
and writing spend their quota and Claude is spent on decisions.

## Who does what

| Role    | Who                                               | Does                                                         |
| ------- | ------------------------------------------------- | ------------------------------------------------------------ |
| Writer  | `hydrogen`                                        | The survey, the outline, the rewrite, the corrections        |
| Auditor | `terra`                                           | The ledger, the diagnosis, the audits, the reader tests      |
| Manager | Sonnet; `sol` when Claude quota must be near zero | Briefs, approving the outline, the decision on each drop     |
| Lead    | the main session                                  | Chooses the files, settles contradictions, reads, installs   |

Oversight follows [delegate](../delegate/SKILL.md): every worker and the manager report red,
yellow and green with pointers, and nobody above reads behind a green. The writer and the
auditor are different vendors on purpose: neither checks its own work. A
reader test always uses a fresh conversation, so the reader knows only the text in front of it.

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

Work in a scratch folder, one per document. Workers never edit the live file: a linked skill is
live in other repos the moment it changes.

1. **Ledger.** The auditor lists every fact in the original as numbered items with line ranges:
   rules, thresholds, names, commands, pointers, definitions, and reasons a rule depends on. For
   a document with hard numbers the writer makes a second list independently and a script merges
   them, because one list alone misses items.
2. **Diagnosis**, by the auditor, against the policy: the document's domain in one sentence, then
   what is mixed in from another owner, topics hidden under one heading, and sub-domains distinct
   enough to move out; and against its rules: items stated more than once, items
   that contradict each other, sections that mix purposes, steps buried in reasons, incidents
   and quotes standing in for rules, facts that belong in another file (which one), terms used
   two ways. Counts and line numbers. This is the "before" measure.
3. **Questions.** The auditor writes the reader tests from the ledger, before any rewrite: about
   15 comprehension questions with answers (hard facts and "what do I do when" cases) and about
   5 placement probes (a plausible new fact; where does it go?). A fresh auditor conversation
   takes both on the original. That score is the baseline.
4. **Outline**, by the writer: the new structure with no prose. Each section's one topic, the
   ledger items that go in it, the items that move to another file and where, the items it
   proposes to drop and why. The manager approves or corrects the outline. Most of the value of
   a rework is decided here, and an outline is cheap to change.
5. **Rewrite to the outline**, by the writer, under the policy's rules and its protected list.
6. **Audit**, by the auditor: each ledger item is `kept`, `changed` (the meaning moved), `moved`
   (to a named home; check the home holds it), or `dropped`, with `rationale-only` tagged apart,
   plus anything `invented`. Changed numbers are listed first.
7. **Decide**, by the manager: each changed or dropped item is `restore`, `fine` or `lead`.
8. **Correct and re-audit**, each worker in its own conversation, at most three rounds. On the
   re-audit the auditor also re-reads its own first verdicts.
9. **Reader tests on the result**: a fresh auditor conversation takes the same questions and
   probes with only the new text. The manager compares with the baseline and spot-checks about
   15 audit verdicts by reading the texts.
10. **Report and install.** The manager reports, red first. The lead reads the new text against
    the original, applies the moves to the other files, checks that links resolve from the live
    path, installs, formats and commits.

## Judging the result

The policy is provisional and so is this skill: no measure is a gate yet. The report gives the
measures, and the lead decides, having read the new document:

- the mixed, hidden and shadow domains found, before and after, and where each sub-domain went;
- comprehension and placement, before and after;
- every ledger item kept, moved to a home that holds it, or dropped on purpose;
- whether the lead would rather edit the new one.

A rework that passes the audit and reads worse is not installed. After each rework, say in the
report which step or measure earned its cost and which did not: that is how this skill is tuned.

## What goes wrong

- **Aiming at length.** See the top. The brief never names a line or word target.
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
Ledger: N items; kept a, changed b, moved c (<homes>), dropped d, rationale-only e, invented f
Restored: N; dropped on purpose: N (<kinds>); for the lead: <items>
Size, for the record: <lines> -> <lines> lines, <words> -> <words> words
Turns: writer n, auditor n; quota before -> after per vendor; manager's Claude share
```
