# Backlog triage, 2026-12-04

Read-only pass over the 24 open tickets (the three git-practices follow-ups skipped). Checked against
the code, `git log` and the three repos' working trees. Nothing edited or committed. Sizes: S under
a session, M one session, L several.

Rubric: `261109-standards-ticket-review-rubric` has one (work-loop `references/devnotes.md`, "A ticket
is a symptom, not a plan": name the diagnosis, check the fix is broad and stable). It held up for
framing (python-version is missing policy, pull-state-reset is a plain bug, workspace-uploads is
missing policy) but it does not catch drift: most verdicts below came from tickets whose work landed
or moved repos with unticked boxes. It has no value, size or already-done check; this report adds
those. The board is also stale: it lists `261203-repo-doctor-link-pin-every-declarer` as open, but it
is in `closed/`.

## Verdicts

Counts: done 6, merge 3, owner 2, live 13, stale 0.

| Ticket | Verdict | Reason and evidence |
| --- | --- | --- |
| 261106-adoption-stock-vibes | done | Last box (branch merges) landed: stock-vibes `9698375` Merge PR #77 `chore/vibes-adoption`; its AGENTS.md runs the shared skills. |
| 261106-adoption-tecmo | owner | Pointer only; no tecmo row in `docs/adopting.md`. Q: are the plan's open questions moot after the Deno exit, so we add the Customers row and close? |
| 261107-standards-libraries-publish | live S | Only box left is the template, now `vibes-repo-example` (text-geometry no longer the template, `docs/adopting.md`). Run pkg-doctor `publish` on it, tick, close. |
| 261108-standards-package-policy-handover | merge | Umbrella whose remaining work is the brand plus vibes-package side: into 261109-standards-brand-extension-point. |
| 261108-standards-repo-doctor-split | live S | Log shows passes 0-9 done, but five Done-when boxes (lines 105-109) are unticked and the `pkg-doctor <moved command>` aliases ("one release, then removed") still print `moved:`. Tick, remove aliases, close. |
| 261108-standards-vibes-scheduler | done | Owner answered all seven decisions; `packages/scheduler` exists at 0.4.2. The two open boxes (file phase tickets) are overtaken; remaining gaps are the three scheduler tickets. |
| 261109-flow-ceremony-automation | live M | Open: delegated end-to-end measurement, bounded wait naming dirty files with mtimes (`grep mtime packages/flow/src` is empty), hooks over-budget line naming the slow test. Risk low. |
| 261109-standards-agy-jobs-budget-table | merge | `skills/agy-jobs/SKILL.md` "Budget per call" still the old table; fix it in the same pass as the move: into 261109-standards-agy-jobs-to-vibes-model. |
| 261109-standards-agy-jobs-to-vibes-model | live M | Owner approved; skill still in `skills/agy-jobs`, vibes-model has `label-rig` but no agy-jobs. Cross-repo handoff, low risk. Value low (no failure cost, only a misfiled skill). |
| 261109-standards-brand-extension-point | live L | Interface done; box 3 (vibes-model `packages/brand`, drop the base kind, vibes-package brand) not started: vibes-model has no brand package. Cross-repo, medium risk; box 4 is an owner call. |
| 261109-standards-code-organization-demux | live M | Nothing done (`skills/code-organization` still has the package half; code-rules has no layer tag). Value low: no failure traces to it. |
| 261109-standards-py-model-package-to-vibes-model | merge | Same work as brand box 3 steps 1-2 (py-model-package moves as the first brand); the hf skill half goes to vibes-model's own ticket: into 261109-standards-brand-extension-point. |
| 261109-standards-ticket-review-rubric | done | Rubric landed (`devnotes.md:111`); box 2 is the owner's read, box 3 is met through board-upkeep filing via that reference. Close. |
| 261111-standards-archive-drive-policy | live S | Part 1 undone: `/Volumes/Archive` has `claude-archive codex-archive project-archive projects` and no `AGENTS.md`. Part 2 (backup scope) is built. Risk low (a doc plus a survey line). |
| 261111-standards-chrome-code-sign-clones-leak | done | Measured today: 1 clone, 2.2 GB, held by the running Chrome (pid 701); was 40 clones, 88.8 GB. Fix is the Chrome for Testing MCP config plus `browser-lifecycle`. |
| 261111-standards-chrome-policy | done | All boxes ticked; `skills/browser-lifecycle` exists. |
| 261111-standards-machine-disk-burndown | owner | Free is 14 GiB (Data volume, 97%), under the 15 GiB floor, with 9 local Time Machine snapshots. Q: run the snapshot thinning and decide `~/.codex` (11 GB, `state_5.sqlite` 5.8 and `thread_history_1.sqlite` 3.8). |
| 261111-standards-test-tmpdir-leaks | done | All boxes ticked; `$TMPDIR` 287 MB and 1,002 entries, was 19.4 GB and 319k. One regression, see Machine hygiene below; file as a small live fix rather than keep this open. |
| 261118-documents-domain-hierarchy-and-length | live L | `doc-rework` skill landed (PR #90) but the policy docs and length rule are not; track shows work blocked on worker permissions since 2026-11-18. Value medium (context cost on every session), risk medium. |
| 261118-scheduler-pull-state-reset | live S | The false-"gone" half is fixed (`slurm_ended`, `commands.py:123`). The reset half is not: `sess["pulled_pages"]`/`["synced"]` clear only in `--rerun` (`commands.py:158`). A hand-cleared host folder still reports success, though `commands.py:70` now fails a run with nothing pulled. |
| 261130-scheduler-workspace-uploads | live M | No `workspace` handling in `packages/scheduler/src`. Evidence: tecmo had 54 specs, 51 missing closure members, and carries a wrapper. Value high for tecmo; tests have a reference implementation. |
| 261203-scheduler-self-resume-and-ghost-jobs | live M | No `self_resumes` or ghost check in scheduler src. Cost seen: a 10 h job (Slurm 1734) needed an ssh `rm DONE` workaround, and a ghost RUNNING job sat 50+ min. |
| 261203-standards-store-policy | live S | Skill, library v1 and the layer-store move are done (`store@0.5.0`). Left: migration tickets in football-scans, stock-vibes, vibes-model. Filing handoffs, not building. |
| 261204-standards-python-version | live S | `requires-python = ">=3.12,<3.14"` still in `packages/scheduler` and `packages/vibes-config-py` (the ceiling that blocked stock-vibes on 3.14). Scaffold templates no longer write it. Needs the written policy in toolchain. |

## Machine hygiene, measured (read-only)

- Free disk: `/System/Volumes/Data` 14 GiB of 460 (97%), under the 15 GiB floor, barely.
- `$TMPDIR`: 287 MB, 1,002 entries (was 19.4 GB, 318,898 entries on 2026-11-11). The producer fix held.
- Chrome `code_sign_clone`: 1 (2.2 GB, the running Chrome's own). Was 40 (88.8 GB). Held.
- Time Machine local snapshots: 9 (2026-12-03 18:46 to 2026-12-04 05:10); they pin whatever was deleted since.
- New small leak: 91 `vibes-flow-finish-wt-*` folders, 16 KB each, all today, from
  `packages/flow/tests/features/finish/finish.test.ts:99`, which uses raw `mkdtempSync` instead of the
  package's `tempDir`. Negligible bytes but it is the rate that grew the old 319k pile; S fix.
- Biggest agent state: `~/.codex` 11 GB (was 8.2 on 11-11; two sqlite files are 9.6 of it), `~/.cache/uv` 6.1 GB
  (was 4.4), `~/.claude/projects` 1.7 GB (was 11.7; `cleanupPeriodDays` works), `~/.yarn/berry` 1.5 GB.
- Read: the two 2026-11-11 producers are fixed and stayed fixed. What keeps free space at the floor is
  `~/.codex` growth, the uv cache and snapshots, all owner calls, not leaks. Hygiene is worth one small
  pass (the test fix, the Archive `AGENTS.md`) and an owner decision on `~/.codex`, not a theme of its own.

## Themes, ranked by value for effort

1. **Close-out pass (S, tickets only).** Close the 6 done, fold the 3 merges, tick repo-doctor-split and
   libraries-publish, refresh the board. Cheapest clarity: 24 tickets become about 14. board-upkeep, mid tier.
2. **Scheduler (S + M + M).** pull-state-reset (S, silent wrong success), workspace-uploads (M, tecmo
   deletes a wrapper and stops a 54-spec breakage class), self-resume and ghost jobs (M, a 10 h job
   and a 50 min ghost). One package, one domain, customers hit these repeatedly. Highest value.
3. **Machine hygiene (S).** The `finish.test.ts` leak, the Archive `AGENTS.md`, then the owner's `~/.codex` call.
4. **Data and store (S).** Python-version policy (the `<3.14` ceiling already cost stock-vibes an install) and
   the store migration handoffs.
5. **Flow ceremony (M).** Quality of life; three leftovers, no failure on record.
6. **Documents (L).** Real value (context cost) but large, and blocked on worker permissions.
7. **Standards demuxes (L, cross-repo).** brand box 3, code-organization demux, agy-jobs move. Tidy, no
   pain on record, highest coordination cost.

## Recommendation

Do the close-out pass first (an hour of ticket work, makes the rest legible), then the scheduler theme
starting with `261118-scheduler-pull-state-reset`: it is S, it is the one ticket where the tool
reports success while outputs sit unpulled, and its code is already half-fixed. Then workspace-uploads.
Leave the demuxes until a customer feels them.

## Owner questions

1. `261106-adoption-tecmo`: are the plan's open questions moot after the Deno exit, so we add the Customers row and close?
2. Free disk is 14 GiB, under the 15 GiB floor: run snapshot thinning, and do you want `~/.codex` (11 GB) pruned or capped?
3. brand box 4: does vibes-package stand on its own, or re-absorb? (Blocks the end of the demux theme.)
4. Python: may we drop `<3.14` from our two library pyprojects now, and which version do new repos start on?
5. Documents: restart `261118` once worker permissions allow, or park it?
