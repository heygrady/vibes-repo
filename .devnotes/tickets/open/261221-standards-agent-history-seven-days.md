---
title: "agent CLIs keep seven days of history: release, daily run, backlog"
status: open
track: standards
from: owner (2026-12-21)
labels: [repo-doctor, scheduler, disk-upkeep, storage]
created: 2026-12-21
updated: 2026-12-21
links:
  - ../../notes/261221-agent-cli-session-logs.md
---

## Why

Owner, 2026-12-21: "We want to clear out those well known log files for those tools at a regular cadence. We
don't need history more than 7 days ago and when we call these in mining tasks we should not be generating those
session logs at all." And: "We're hoping for something graceful, not something brutal."

## Built, on `docs/agent-temp-files`

- `repo-doctor machine` (`packages/repo-doctor/docs/machine.md`): the check, and `--prune` with `--apply`.
- `vibes-scheduler clean --older-than` also empties the Drive cache, and is a no-op on a `local` host no job used.
- `skills/disk-upkeep`: the policy (`references/agent-cli-state.md`) and `scripts/daily-expire.sh`.
- vibes-model `feat/basalt-32-slots`: a rig-core call leaves no session. tecmo: the hand prune is gone.

## Done when

- [ ] repo-doctor, scheduler and the skills are released, rig-core too, and the repos' pins moved.
- [ ] The owner has said whether the daily run is installed (`daily-expire.sh install <repo>...`).
- [ ] Claude has no transcript and Grok no session over 7 days old (17 and 17 on 2026-12-21, before a sweep).
- [ ] Codex has no unnamed thread over 7 days old. The backlog of 40,009 is being cleared in one pass on
      2026-12-21 through Codex's `thread/delete` (4 a second, about 3 hours), not by the daily run.

## Owner decisions

- Shrinking Codex's two databases (9.7 GiB) needs a VACUUM with Codex closed. Deletes only free pages inside.
- 239 old named threads stay; 165 of them are Codex's own "guardian" subagents.
- `/Volumes/Archive/codex-archive` (19 GB, old interactive sessions): the owner said delete, 2026-12-21; the delete was started that day.
