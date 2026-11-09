# Clean up orphaned processes on sight

Track: skills (work-loop, disk-upkeep or a new process-upkeep reference). Opened 2026-11-09 from
football-scans.

## Owner (2026-11-09)

> "Make a ticket in vibes-repo to always clean up orphaned processes that we find even if we don't
> remember which agent created them"

## What happened

football-scans found 10 leftover Python processes on the owner's Mac: a multiprocessing pool (8
workers, 21 h old, no parent job) and a local Surya OCR server plus resource trackers from a
scratch venv (12 days old). No agent remembered starting them; they held memory. The owner said
"kill them please". One resource tracker needed `kill -9`.

## Rule to write

- An orphan is a process from this repo's tree, venvs or scratch folders whose parent job or
  session is gone (parent pid 1, no live job log, no open BUSY line). Kill it when found: SIGTERM,
  then SIGKILL after a few seconds. Not knowing which agent made it is not a reason to keep it.
- Not orphans (never killed): operator-owned servers (dev servers, the owner's apps), anything
  with an open `BUSY` / `heavy busy` line, live job loops (e.g. a queue loop with a fresh log),
  processes from other repos' live sessions.
- Log one line (what, pids, age) in the repo's daily log.
- Prevention: jobs that spawn pools or servers clean them up on exit (context managers, process
  groups, `atexit`); a session's finish checks for its own leftovers (`ps` by repo path).

## Done when

The rule is in work-loop (finish step) or disk-upkeep with a short `ps` recipe, and the job
standard says how spawned children are reaped.
