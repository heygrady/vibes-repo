---
title: "tecmo-super-bowl disk burndown (for tecmo's agent)"
status: open
track: standards
created: 2026-11-07
updated: 2026-11-07
---

Filed here because tecmo's files are read-only for football-scans' agents; tecmo's agent picks this up. The internal drive fell under its 15 GiB floor on 2026-11-07 (shared by both repos). Policy: the new `skills/disk-upkeep/` skill; survey: `reports/261107-disk-survey.tsv`.

Owner (2026-11-07): "ticketing off policy violations, burning them down one by one every time we have a disk warning".

The closed `artifact-retention` track left tecmo's open ticket `261025-disk-growth-leaks-and-local-prune`. First steps per the survey:

## Done when

- [ ] A tracked `docs/storage.md` designation table for `.local/{cache,scratch,research,data,models,runtime,database}`.
- [ ] README designations for `.local/scratch/*` and `.local/research/*` (about 18 GB expirable), then expired.
- [ ] The leak fixes in `261025-disk-growth-leaks-and-local-prune`.
- [ ] Duplicate HF and uv caches collapsed.

## Log

- 2026-11-07: filed from the disk survey for tecmo's agent.
