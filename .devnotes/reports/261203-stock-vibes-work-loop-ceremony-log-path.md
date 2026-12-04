---
repo: stock-vibes
skills: [work-loop, commit-everything]
agent: claude-opus-5-5 (low), working agent
date: 2026-12-03
---

Landed stock-vibes PR #75 (`feat/model-forecasts`) with `yarn vibes-flow ceremony` (flow 0.11.0).

## Friction

- **vibes-flow ceremony, announce step:** it wrote the `RELEASE CEREMONY` line into the
  per-person log (`.devnotes/log/2026-12-03-heygrady.md`, correct) and then ran
  `git add -- .devnotes/log/2026-12-03.md`, which failed: `fatal: pathspec
  '.devnotes/log/2026-12-03.md' did not match any files`. The ceremony stopped. Workaround (off
  policy): I committed the log line by hand and reran it. The rerun saw the open announce line
  and landed cleanly. The write path knows about per-person logs, but the staging path still
  builds the date-only name. The done line (written on `main`, left uncommitted) went to the
  right file.
- **commit-everything via vibes-flow:** the Haiku commit pass went around `vibes-flow commit
  --apply` because it had a staged `git mv` (a ticket moving `open/` -> `parked/`), which has to
  name both paths in one commit. The plan/apply step does not seem to handle a staged rename.

## Suggested polish

- In the announce step, stage the same path the log writer uses (one helper for both).
- Have `commit --plan` keep a staged rename as one unit.
