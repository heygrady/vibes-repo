---
title: "tecmo-super-bowl disk burndown (for tecmo's agent)"
status: closed
track: standards
created: 2026-11-07
updated: 2026-11-09
---

Filed here because tecmo's files are read-only for football-scans' agents; tecmo's agent picks this up. The internal drive fell under its 15 GiB floor on 2026-11-07 (shared by both repos). Policy: the new `skills/disk-upkeep/` skill; survey: `reports/261107-disk-survey.tsv`.

Owner (2026-11-07): "ticketing off policy violations, burning them down one by one every time we have a disk warning".

The closed `artifact-retention` track left tecmo's open ticket `261025-disk-growth-leaks-and-local-prune`. First steps per the survey:

## Done when

- [x] A tracked `docs/storage.md` designation table for `.local/{cache,scratch,research,data,models,runtime,database}`.
- [ ] README designations for `.local/scratch/*` and `.local/research/*` (about 18 GB expirable), then expired. (Designations done 2026-11-07; expiry and archive actions wait for the owner's go.)
- [ ] The leak fixes in `261025-disk-growth-leaks-and-local-prune`.
- [x] Duplicate HF and uv caches collapsed. (Owner 2026-11-07: not the issue; HF documented per model in tecmo `docs/storage.md` as keep-and-ignore; `~/.cache/uv` pruned with `--force`, 10 to 1.6 GiB.)

## Log

- 2026-11-07: filed from the disk survey for tecmo's agent.
- 2026-11-07 tecmo agent: first pass done, read-only except uv's own prunes. tecmo now has
  `docs/storage.md` (designation table incl. home caches and `~/.codex`), README designations in
  the big `.local/scratch/*` and all `.local/research/*`, and the ranked list
  `tecmo/.devnotes/reports/261107-disk-burndown.tsv`. `uv cache prune` on tecmo's `.local/cache/
  {uv,marker-uv,paddle-uv}`: 6.0 GiB logical, `df` unchanged (Time Machine local snapshots of
  15:23 and 16:24 hold the blocks). Free 15.1 GiB before, 14.6 after (other writers). Survey
  corrections: `research/project-50/parking-link-probe-v1` and the `unified-player-data-prev-*`
  stamps are hard links (0 unique bytes); the two HF caches hold different models. Codex growth:
  the SQLite thread stores (6.3 GiB) are the unbounded part; policy proposed in tecmo
  `261025-disk-growth-leaks-and-local-prune`. Diagnostics:
  `reports/261107-disk-upkeep-first-use-diagnostics.md`.
- 2026-11-07 tecmo agent, pass 2 on the owner's rulings: five folders archived and verified
  (~4.0 GiB), readers repointed; `claim-heal-v1` kept after finding the span builder reads its
  paid ledgers. List v2 `tecmo/.devnotes/reports/261107-disk-burndown-v2.tsv`; skill notes v2
  `reports/261107-disk-upkeep-first-use-diagnostics-v2.md` (silence the model and package cache
  false alarm; check readers by segment and manifests; archive includes the repoint).
- 2026-11-07: both diagnostics reports folded into `skills/disk-upkeep/SKILL.md` and deleted
  (PR from branch `docs/disk-upkeep-first-use`): one `du` call, `df` lag, tools' own prunes, rebuild
  cost, one burndown ticket with a TSV row per item, model and package caches keep-and-ignore,
  archiving with every reader repointed, agent-CLI state.
- 2026-11-09: Closed (cancelled): customer work. The policy half landed as the disk-upkeep skill; the leaks and expiry are tecmo's own tickets (`261025-disk-growth-leaks-and-local-prune`), and the 15 GiB floor is now machine-wide, so nothing repo-specific is left here.
