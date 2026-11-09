---
title: "Clean up orphaned processes on sight: prevention first, then a kill recipe tied to the orphan test"
status: closed
track: workflow
created: 2026-11-09
updated: 2026-11-09
---

Closed (completed).

**Diagnosis:** missing policy plus a shadow domain: the lifecycle of the processes a job spawns has no owner, so pools and servers outlive the job and the agent that started them. Opened from football-scans, which found 10 leftover Python processes (a multiprocessing pool of 8 workers, 21 h old with no parent job; a local Surya OCR server and resource trackers from a scratch venv, 12 days old); none was remembered, they held memory, and one tracker needed `kill -9`.

Owner (2026-11-09): "Make a ticket in vibes-repo to always clean up orphaned processes that we find even if we don't remember which agent created them".

**Prevention first (the broad fix).** A job that spawns pools or servers cleans them up on exit: context managers, process groups, `atexit`; the job standard says how spawned children are reaped. A session's finish checks for its own leftovers (`ps` by repo path).

**The kill recipe, tied to the orphan test.** An orphan is a process from this repo's tree, venvs or scratch folders whose parent job or session is gone: parent pid 1, no live job log, no open `BUSY` / `heavy busy` line. That test already guards live work, so not remembering which agent made it is not a reason to keep it: kill it (SIGTERM, then SIGKILL after a few seconds) and log one line (what, pids, age) in the repo's daily log. Never killed: operator-owned servers (dev servers, the owner's apps), anything with an open `BUSY` line, live job loops (a queue loop with a fresh log), processes from other repos' live sessions.

## Done when

- [x] The prevention rule is in the job standard (work-loop finish step or the scheduler's job contract), with the reaping patterns.
- [x] The orphan test, the not-orphans list and a short `ps` recipe are in work-loop (finish step) or disk-upkeep.

## Log

- 2026-11-09: filed from football-scans.
- 2026-11-09: reworked per the rubric review: kept (the owner asked for kills even when the maker is unknown); led with prevention and tied the kill recipe to the orphan test; front matter added.
- 2026-11-09: done, a default (opt-out in `AGENTS.md` Rules). One home: new work-loop `references/processes.md` (prevention patterns for Python, Node and shell; the session check; the orphan test; the not-orphans list; the `ps` recipe; SIGTERM then SIGKILL and one log line). work-loop step 1a gets the "a job reaps what it spawns" bullet beside the BUSY line (the existing home for long jobs; the scheduler's job contract does not exist yet), and the finish a new step 3, Leftovers (later steps renumbered; github-mode and choices updated). choices.md has the default's row; disk-upkeep's leftovers list links it. To stay under 200 lines, work-loop's publish step moved its owner quote to the `publish` skill's When. Behavior change for customers at their next skills pin.
