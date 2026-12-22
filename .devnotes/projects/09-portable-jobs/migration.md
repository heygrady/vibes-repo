# 09: which jobs convert, stay or go

Part of [09: portable jobs](README.md). Liveness comes from each repo's `job-trust.json` and run-state
files read on the Mac on 2026-12-21. football-scans clears its state files, so an old launch there may
be missing. **Before any deletion, search for callers and pinned provenance**, and tell the repo's
active session. The survey behind the order:
`football-scans/.devnotes/notes/261221-drive-jobs-survey.md`.

## Convert, in this order

| Family | Repo | Becomes | Watch for |
| --- | --- | --- | --- |
| card-join-score, card-join-score-drive | tecmo | one parts job (the first proof) | live batch; pin held at 0.25.2 |
| card-join-train | tecmo | one-result job | saves only at the end today |
| media-guides-paddle18, -3090-, -5090- | football-scans | one parts job; workers from `$JOB_GPU_GIB` | uploads a Drive key; writes straight into the product |
| media-guide-reading-v4 | football-scans | CPU parts job with `endpoint: qwen4` | requeues itself (`chain.py`); state outside the run; uploads packages from `.venv` |
| media-guide-claims | tecmo | parts job | names 5090 paths |
| helmet-art and photo jobs | tecmo | parts jobs, only if they run again | lowest priority on the 5090 |
| block-type, region, continuation, splitter, ad mask | football-scans | convert each **when it next retrains** | not before |

## Leave as they are

- stage-path, ratings-path, stage-path-plan, stage-code-snapshot: 5090 only.
- serve jobs: serve-core renders them.
- The scoring lease (`rented_gpu/scoring/`): works on the Mac and L4. Frozen, no new users.
- stock-vibes' four specs: never run. Rewrite from the template if they are ever launched.
- zelda-characters: one spec, a fourth consumer that the first count missed.

## Deletion candidates (git keeps them)

football-scans, `tools/rented-gpu/jobs/`:

- region-oof-v15b, -v16, -v17 (all folds); region-train-v15 to v22 variants; region-annotate-v17 to
  v22h; region-articles-smoke-r1 to r6
- continuation-* v11 to v14, **except those the current runbook still calls**
  (`packages/continuation-model/docs/runbook.md`: `-inputs-v11`, `-inputs-v12`, `-inputs-v13`,
  `-calibrate-v12`; checked 2026-12-21); splitter-* v1
- marker-*; one-off paddle runs: trial, batch, bakeoff, finish, image, keyed, new-sources, rescan,
  si2000, textpx
- the 7 `*-variants.json` and similar files that are not job specs

tecmo, `tools/rented-gpu/jobs/` (last run 18 to 35 days ago):

- finder-infer, linker-stage-d*, linker-slate, combine-*, identity-stage-d, identity-score,
  coreference, mentions-fill, chain-decide, glirel, claim-reader-*

Scripts used only by deleted specs go with them.

## Launchers to retire (football-scans, `tools/rented-gpu/src/rented_gpu/`)

| Module | Lines | Still used by |
| --- | --- | --- |
| `runner.py` (RunPod) | 989 | `gpu_host.py`, `host_admin.py`, `background_queue.py`, `shell_syntax.py`; tests |
| `gpu_host.py` (5090) | 498 | imported by `host_admin.py` (used by `paddle18_queue.py`) and `background_queue.py`; run as a command by `rescan.py` and the `continuation_v14` and `v15` drivers; tests |
| `assets.py` | 309 | `shell_syntax.py`; run as a command by `region_v23_types.py` |
| `pod_watchdog.py` | 163 | nothing found outside the pod path |
| `backfill_yield.py` | 30 | `gpu_host.py`, `background_queue.py` |

Also `job_spec.py`, `job_values.py`, `gpu_pull_record.py` and the pod `image/` folder. They cannot go
in one step. Order: delete the finished drivers (`continuation_v14`, `v15`, `rescan`, marker queues) if
their session agrees, move `paddle18_queue` and `region_v23_types` to `vibes-scheduler`, then delete the
launchers and their tests. `pending.py` (continuation-model), `pair.py` (best-blocks) and
`paddle_vl18_embed_inputs.sh` also print or document the old command. The README there has said they go "once the lead says
so" since 2026-11-16.
