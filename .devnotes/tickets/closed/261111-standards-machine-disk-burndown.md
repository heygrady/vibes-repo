---
title: "Machine disk burndown (2026-11-11): Chrome clones, $TMPDIR leaks, snapshots"
status: closed
track: standards
created: 2026-11-11
updated: 2026-12-04
---

The internal drive is at about 14 GB free, under the 15 GiB machine floor (`disk-upkeep`). The
survey found the missing 80 GiB: [261111-machine-disk-survey](../../notes/261111-machine-disk-survey.md)
(TSV beside it). Nothing was deleted; the owner runs the commands in the report (they are also the
first three rows below). The harness's auto mode refuses sweeps of system temp folders.

## Rows

| Item | GiB | Designation | Suggested action |
| --- | ---: | --- | --- |
| Chrome `code_sign_clone.*` in `/private/var/folders/.../X` | 88.8 | scratch | owner command 1 (keeps the live clone) |
| `$TMPDIR` test leaks | 19.4 | scratch | owner command 2 (older than 2 days) |
| Time Machine local snapshots | pins the above | owner call | owner command 3, after the deletes |
| football-scans `blocks.sqlite` freelist | 4.3 | keep, this | no in-place VACUUM (needs 34 GB headroom, rewrites the snapshots); leave, or rebuild on the 5090 |
| Steam, Oxygen, CrossOver, Whisky, OpenEmu | about 30 | owner decision | move to the Archive drive |
| Claude Desktop `vm_bundles` | 10.2 | owner decision | delete or keep |
| `~/.claude/projects` | 11.7 | owner decision | set `cleanupPeriodDays` |
| `~/.yarn/berry` | 9.5 | cache | `yarn cache clean` |
| `~/.cache/uv` | 5.3 | cache | `uv cache prune --force` |
| `~/.codex` 8.2, `~/.gemini` 6.0 | 14.2 | scratch | tecmo 261025 (producer fix) |
| iMovie 3.5, GarageBand 1.1, sleepimage 2.0 | 6.6 | owner decision | remove or keep |

## Done when

- [x] Owner ran commands 1 to 3 and recorded the free space after (and the snapshots, per `disk-upkeep`). (2026-11-11 clones and temp sweep; 2026-12-04 the local Time Machine snapshots thinned, free 14 to 48 GiB on `df /`, one local snapshot left.)
- [x] Producer fixes: [test temp leaks](../closed/261111-standards-test-tmpdir-leaks.md), [Chrome clones](../closed/261111-standards-chrome-code-sign-clones-leak.md).
- [x] Owner decisions above answered, rows designated. (2026-11-11 log: games, Claude Desktop VM declined; caches cleaned; `~/.codex` 11 GiB kept on purpose, 2026-12-04: its thread databases.)
- [x] A new dated survey after the burndown (`disk-upkeep` step 1, accounting check). (2026-12-04 accounting at the owner's "do the normal disk management stuff": the growth was tecmo's `.local` (93 GiB, mostly `work/gpu-host` from 5090 pulls) and `~/.codex` (11 GiB); no unexplained bytes.)

## Log

- 2026-11-11: filed from the machine survey (football-scans session). `disk-upkeep` gained the accounting check, the Chrome clone and $TMPDIR entries and the corrected Time Machine paragraph.
- 2026-11-11: owner decisions. **Done:** the 39 stale Chrome clones (86 GB) were deleted. `yarn cache clean --all` took the global ~/.yarn/berry from 9.5 GiB to 0.4. `uv cache prune --force` freed 0.9 GiB (5.3 to 4.4). Claude Code `cleanupPeriodDays` is now 14. **Owner runs** (root-owned): `sudo rm -rf /Applications/iMovie.app /Applications/GarageBand.app "/Library/Application Support/GarageBand" "/Library/Audio/Apple Loops" "/Library/Application Support/Logic"` (~7 GiB; no Logic Pro or MainStage installed), and the 2-hour $TMPDIR sweep in the report (~17 GB). **Declined:** moving the games ("DO NOT move games") and the Claude Desktop VM image ("will keep coming back"). Owner on these: "low quality fixes ... we removed 100GB of tmp folder bloat and that was the big win." Lesson for the next survey: look for leaks first (/private/var/folders); app data and games are not burndown items.
- 2026-11-11: agent-CLI transcripts. vibes-model rig-core fixed the Claude half (`--no-session-persistence`, or the transcript project removed on release; 261111-rig-core-agent-cli-session-state). The 75 existing `rig-reviewer` projects (535 MB) age out under `cleanupPeriodDays` 14 or the owner removes them. Codex is ephemeral. agy (`~/.gemini/antigravity-cli`, 4.3 GB) has no ephemeral flag or delete command: a documented gap.
- 2026-11-11: agy state measured. It is bounded, not leaking: a rolling 500 conversations, about 4.4 GB (conversations 3.0, brain 1.3); details in agy-jobs `references/state.md`. No cleanup. Recheck the count after agy updates.
- 2026-11-11 evening (football-scans-a5): rechecks. agy still a rolling 500 conversations (oldest 2026-11-09, newest 2026-11-11, conversations 3.0 GB): bounded, no action. Chrome code-sign clones: 1 (2.1 GB, the running Chrome's own), no stale clones: no action.
- 2026-12-04: stays open (backlog close-out, [triage report](../../reports/261204-backlog-triage.md)). Both producer fixes are done and held. Free is 14 GiB on the Data volume (97%), under the 15 GiB floor, with 9 local Time Machine snapshots; `~/.codex` is 11 GB (`state_5.sqlite` 5.8, `thread_history_1.sqlite` 3.8). Owner asked today: run the snapshot thinning, and do you want `~/.codex` pruned or capped? Owner to decide.
- 2026-12-04: closed (completed). Triage 2: free space is 48 GiB (floor 15) after the owner's "do the normal disk management stuff" thinned the local Time Machine snapshots; both producer fixes are closed; the new growth is not this ticket's: tecmo's `.local` (93 GiB, `work/gpu-host`) is tecmo's own `local-upkeep` lease and expiry, `~/.codex` (11 GiB, its thread databases) is kept on purpose. A new pile gets a new survey, not this ticket.
- 2026-12-04: Closed (completed).
