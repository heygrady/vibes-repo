---
name: delegate
description: Hand work to a subagent and oversee it without doing it twice - when to delegate, the rig's low, mid and high model tiers (claude haiku/sonnet/opus, codex luna/terra/sol, agy helium/helium/neon, or any rig that names its own) and effort, the four lanes (lead, detailed, planned, bulk) and which tier suits each, the brief (goal, done-when, the policy to follow, what is already decided, the report wanted), the red, yellow and green report every delegate returns with evidence pointers, what the overseer reads (the report, every red, a sample of yellow, one probe chosen in advance) and does not (the whole output, the work again, a poll loop), how trust is earned per kind of task and when to tighten, picking the cheapest manager that can decide, and layers of managers that roll reports up. Use when spawning any subagent or worker, choosing which model, tier, effort or vendor a task goes to, when a skill says "a mid-low agent" (tier-effort), when the session runs on Codex, agy or another rig, sequencing work across agents, writing a brief, putting a manager in charge of workers, reading a delegate's report, when oversight is costing as much as the work, or when tempted to re-read or re-check what a delegate did.
---

# Delegate

Delegating pays only when the overseer spends much less than the work would have cost. The
standing temptation is to read everything the delegate produced "to be sure", which does the work
twice and trusts nobody. The standing risk on the other side is a confident report over a wrong
result. This skill is the balance: **trust the delegate, make its report show where to look, and
look only there.**

Owner, 2026-11-13: "Lean towards trusting agents and having the reports highlight the red,
yellow, green issues so that oversight can redirect without doubling all of the work."

## When to delegate

- Delegate work that is independent, has a clear done-when, and would fill your context with
  reading you do not need to keep: a survey, a burndown, a doctor pass, repairing a red test or
  check you found ([work-loop/references/triage.md](../work-loop/references/triage.md)), or the
  ceremony.
- Do it yourself when it is a handful of tool calls, a lookup whose target you know, or a
  decision that is yours.
- Pick the lane first (below), then the cheapest agent in it that is trusted for that kind of
  task ([agent-workers](../agent-workers/SKILL.md) for other vendors' agents). A manager exists
  to keep decisions cheap, so a manager that reads everything has no reason to exist.

## Rigs and tiers

Skills name tiers, not models, because the session may be driven by Claude Code, Codex, agy or
another rig. Every rig is assumed to start subagents on a low, mid and high tier the operator
approves; [references/rigs.md](references/rigs.md) holds those prerequisites, the model table per
rig, effort and what to do on an unlisted rig. In short:

| Tier | claude | codex | agy      |
| ---- | ------ | ----- | -------- |
| low  | haiku  | luna  | helium |
| mid  | sonnet | terra | helium |
| high | opus   | sol   | neon   |

Prefer the lowest tier that suits and low effort; medium effort when the task is known to
benefit, never high on the low tier. Frontier models (fable, astra, carbon) are avoided; Gemini
3.x, argon, and carbon are never used, and hydrogen is legacy (phased out in favor of helium). On
**agy**, always delegate through the `swarm` tool (`action: "add"`, e.g. `model:
"gemini-helium-low"`), never the deprecated `invoke_subagent` tool (which only exposes deprecated
`flash`/`flash_lite`, not helium; [references/adapters.md](references/adapters.md)).

## Lanes

Provisional (owner, 2026-11-13: "We're still figuring out this ability to utilize the other agent
types and which works best"). Work is sequenced into four lanes, so each task goes to the cheapest
agent that suits it and the quotas of every vendor are spent evenly, not one vendor's alone.

| Lane     | What goes in it                                                                 | Tier and effort        |
| -------- | ------------------------------------------------------------------------------- | ---------------------- |
| Lead     | Working with the owner on policy; the roadmap; sequencing the other lanes       | the main session       |
| Detailed | Work with many decisions in it                                                  | high, low or medium    |
| Planned  | We know what we need, the process is decent and the policy stable               | mid, low or medium     |
| Bulk     | Scanning many files; a rough pass that adapts or migrates and preps a follow-up | low, low               |

The driving rig's own model for the tier comes first; another vendor's worker at the same tier
([agent-workers](../agent-workers/SKILL.md)) spreads the load across quotas.

- **Planned work reports upward**: a policy gap, or a mixed, hidden or shadow domain it runs
  into, is a yellow in its report, not something it settles.
- **Bulk work is followed**, by a planned pass that finishes what the rough pass prepared.
- **A task that turns out to be in the wrong lane moves**: decisions piling up in a planned task
  send it to the detailed lane; a detailed task that became routine is finished in the planned
  one. Say so in the report.
- **When giving out work, say which lane and agent each task went to and why.** Three things are
  being learned, and the record is how: what a task costs on each quota, which tier a kind of task
  needs, and the quality each agent gives for it. The last goes in the trust record (below); the
  first is the quota read before and after (`rig-core quota` where the repo has it).
- A repo may narrow the table in its `AGENTS.md` (a vendor it has no workers for, a model it does
  not use).

## The brief

A delegate knows only what the brief says. Five things, short:

1. **The goal and the done-when**, as something checkable.
2. **The policy to follow**, by path (a skill, a doc): "on policy" is what you will trust it on.
   A skill you name is one you have read for this task; a skill named unread gets followed
   nowhere (football-scans, 2026-11-13).
3. **What is already decided or ruled out**, with the owner's words where they matter, and
   anything it cannot see in the files.
4. **The limits**: what not to touch, what needs your go, how many turns or minutes.
5. **The report**: the format below, and the one or two facts you will check (so it knows). A
   brief that submits queued jobs says who reads their results: the delegate, with a watcher, or
   you; "score them later" with nobody waiting on the queue scores nothing.

A background delegate's working folder resets between Bash calls: tell it to prefix every command with `cd <repo> && ` (the owner's allow rule for `yarn vibes-flow ceremony` may need the same prefix to match) and to check which repo it is in before a ceremony.

State the question, not your answer: a delegate handed a hypothesis returns it confirmed.

## The report every delegate returns

**The report is a file, and the reply points at it.** A delegate writes its report where the
repo keeps reports, and replies with the red, yellow and green summary and the path. A result
that exists only in a reply is lost at the next compaction and cannot be handed to the next
agent; a table printed into a reply is cut off when it is long. Never brief a delegate to print
its findings and write no files.

- **Where:** `.devnotes/projects/<project>/reports/` when the work belongs to a project, else
  `.devnotes/reports/` (work-loop `references/devnotes.md`).
- **Name:** `<yymmdd>-<slug>.md`, with its data beside it under the same stem (`.tsv`, `.json`).
  Rows and counts go in the data file; the report says what they mean.
- **Top of the report:** who wrote it (agent, model, effort), the date, what it read and ran,
  what it wrote, and whether anything was changed.
- **A worker whose sandbox cannot write there** writes to the repo's scratch and says so; the
  overseer moves the file. A read-only subject (another repo's checkout) never means a
  report-less job: the report is written in the repo the delegate runs from.
- **Ceremony delegates** (commits, the board) are the exception: their reply is the report.

The format, inside the file and in the reply:

Red first, then yellow, then one line of green. Each red and yellow item carries a **pointer**
(a path and line, a command, a count) so the overseer can check that item alone.

| Colour | Means                                                                                  | The overseer         |
| ------ | -------------------------------------------------------------------------------------- | -------------------- |
| Red    | Failed, blocked, off policy, a result that contradicts the brief, something lost       | Reads and acts       |
| Yellow | A judgment call it made, a workaround, something not checked, something it is unsure of | Samples; redirects   |
| Green  | Done on policy, with the counts that show it                                            | Does not read behind |

Also always present: **what it did not do**, and **what it would check if it were you**. A
report on a job of any size with nothing yellow is itself a yellow: ask what was unsure.

```text
RED: <item> (<pointer>) ...            or: none
YELLOW: <item> (<pointer>) ...         or: none
GREEN: <what is done>, <counts>
NOT DONE: <what, why>
CHECK IF YOU CHECK ONE THING: <the fact and how to check it>
```

## What the overseer reads

- **The report.** Not the transcript, not the output files.
- **Every red**, through its pointer.
- **A sample of yellow**: the ones that could change a decision; the rest stand.
- **One probe, chosen when the brief was written**: a check that costs seconds, is independent
  of the delegate's own account, and would catch a lazy or wrong result. A count that must add
  up, a search that must come back empty, a diff stat, one seeded item read in full.
- **The product, once, when you are the one who ships it** (a document others will follow, a
  release). Read the final thing, never the intermediates.

## What the overseer does not do

- Re-read the whole output, or re-run the work, to see whether it agrees.
- Poll. A background agent notifies when it is done; a wait loop spends the overseer's quota on
  nothing. Do other work or end the turn.
- Re-word, re-format or re-commit what a delegate did on policy.
- Pull files into its own context that it could pass on by path.
- Fix a delegate's miss itself by default: send the red back to the same agent, which still has
  its context, unless the fix is smaller than the message.

## Trust is earned per kind of task

Trust is a record, not a memory: it lives in the repo's `.agents/trust.md`, one row per agent and
kind of task with its level, one line of evidence with the date, and the probe that works for
it. Read it before briefing, so a new session or a compacted one starts from what was earned.
Change the row when a tiptoe passes, a probe fails or the owner rules, in the same turn. A repo
without the file starts one from `templates/trust.md`. A row is about a kind of task, not an
agent's reputation: trusted for surveys says nothing about edits.

- **A new kind of task, or a new worker**: tiptoe. One item, read in full; then a few, probed;
  then trusted, with the probe only. Each step up is a changed row.
- **A probe fails**: widen to a sample. The sample fails: the work is redone, by a different
  agent or with a corrected brief, and the brief's gap is written down.
- **Always read in full**, whoever did it: anything that cannot be undone, anything that spends
  money or the owner's quota, anything that leaves the machine.
- **Ceremony delegates** (commits, the board) are trusted outright: read their report for red.

## Managers and layers

- A manager's report is the same three colours, **rolled up**: its workers' greens become one
  line, their yellows are decided or passed up, their reds are passed up with pointers. The lead
  reads the manager's report and nothing below it, except through a pointer.
- Bookkeeping is a script, not a manager's reading: merging lists, counting verdicts, drawing a
  sample, assembling the next brief from the last report.
- Workers hand each other files by path. A manager that relays content between workers has read
  it twice for nothing.
- The manager reports its own cost (turns, each quota before and after, its share). A manager
  that cost more than its workers is a red.

## What goes wrong

- **The double read.** Oversight that costs as much as the work. The cure is the probe and the
  pointers, not more care.
- **The all-green report.** Prose that says it went well and shows nothing. Ask for the format.
- **The missing done-when.** The delegate decides what done means, and reports that it is.
- **Trust by habit.** A worker that was right on surveys is given an edit with no tiptoe.
- **Distrust by habit.** Every report re-verified because one was once wrong. Fix the brief or
  the probe, and say which.
