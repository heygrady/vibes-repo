# The diagnostic turn (opt-in)

The skills were written before most of the situations they will meet. Diagnostics is how they
learn: in repos that turn it on, an agent that hits a gap in a skill files a short report in
vibes-repo, where the next agent to change that skill reads it.

A repo turns it on with a line in its `AGENTS.md`: `Diagnostics: on`. Without that line, skip this.

## When

At the end of your task, after your report back, **only when you have something to say**: a
skill got in your way, sent you somewhere wrong, was out of date, or was missing something you
had to work out. A task that went smoothly needs no report; "it just worked" is not a finding.

- **Who:** the working agent, and a delegate handed a skill-driven job (a test-doctor or
  package-doctor pass, a split, a publish).
- **Not the ceremony passes** (commit pass, board upkeep): they put a skill surprise in their
  report back to the working agent, which carries a real one into its own report. Reports from
  every pass repeated the same few findings and were mostly noise.

## The report

A new file, `~/projects/vibes-repo/.devnotes/reports/<YYMMDD>-<repo>-<skill>-<slug>.md` (`skill`
is the main one concerned; `slug` a few words for the task). Write only your own report.

**Leave it uncommitted, even though it is in another repo.** That is by design, not a gap:
vibes-repo's next commit pass commits it, and you have nothing more to do with it.

```markdown
---
repo: football-scans
skills: [split-file, code-organization]
agent: <model> (<effort>), <role: working agent | test-doctor pass | ...>
date: YYYY-MM-DD
---

What the task was, in a line.

## Friction

Where you hesitated, backtracked or guessed, and why. Name each workaround (off policy), fallback
(missing policy) and false guard (bad policy) you used or hit, and any mixed, hidden or shadow
domain behind it (owner, 2026-11-08).

## Wrong or out of date

Instructions that were inaccurate or out of sync with the repo or another skill. Quote the line.

## Suggested polish

The edit you would make, as concretely as you can.
```

Leave out a section with nothing in it. A specific line beats a general impression. A line on
what helped is welcome when it explains a choice, not as a section to fill.

## What happens to it

`.devnotes/reports/` holds only open reports. An agent about to change a skill in vibes-repo reads
the reports that name it first; when the folder passes about ten files, the next vibes-repo
session triages it. Each report ends one of four ways, and is then **deleted** in the same pass
(git history keeps it; there is no archive):

- **fixed:** the skill changed;
- **ticketed:** a vibes-repo ticket holds the work and states the finding itself (do not link the
  report; it will be gone);
- **folded:** a lesson seen in two or more reports goes in the repo's field notes (vibes-repo keeps `docs/field-notes.md`);
- **no change:** the log line says why.

The log line or commit says which, so the trail stays in the history.

## Tickets

File a vibes-repo ticket (`.devnotes/tickets/open/`, its template) instead of a report only for
something that clearly needs work on the standard: a skill that sends agents somewhere wrong, a
tool bug, a missing skill.
