# The diagnostic turn (opt-in)

The skills were written before most of the situations they will meet. Diagnostics is how they
learn: in repos that turn it on, every agent ends each task with a short report on how the skills
worked for it, filed in vibes-repo, where the owner and the next skill edit read them.

A repo turns it on with a line in its `AGENTS.md`: `Diagnostics: on`. Without that line, skip this.

## When

At the end of each task you were given, after your report back: the working agent after its final
report, a delegate (commit pass, board upkeep, a split) after its own. One report per task, even
when it went smoothly: "it just worked" is a finding too.

## The report

A new file, `~/projects/vibes-repo/.devnotes/reports/<YYMMDD>-<repo>-<skill>-<slug>.md` (`skill`
is the main one you used; `slug` a few words for the task). Write only your own report.

**Leave it uncommitted, even though it is in another repo.** That is by design, not a gap:
vibes-repo's next commit pass commits it, and you have nothing more to do with it.

```markdown
---
repo: football-scans
skills: [split-file, code-organization]
agent: <model> (<effort>), <role: working agent | commit pass | board upkeep | ...>
date: YYYY-MM-DD
---

What the task was, in a line.

## Helped

Where an instruction got you to the right answer faster.

## Friction

Where you hesitated, backtracked or guessed, and why.

## Wrong or out of date

Instructions that were inaccurate, misleading, out of sync with the repo or with another skill.
Quote the line.

## Suggested polish

The edit you would make, as concretely as you can.
```

Empty sections can say "none". Keep it short; a specific line beats a general impression.

## Tickets

Rarely. Reports are the default. File a vibes-repo ticket (`.devnotes/tickets/open/`, its
template) only for something that clearly needs work on the standard and would be lost in a
report: a skill that sends agents somewhere wrong, a tool bug, a missing skill. Say so in the
report and link it.
