---
repo: football-scans
skills: [model-package, label-rig]
agent: claude-opus-5-5 (low), working agent (background stream)
date: 2026-11-10
---

Block-type burndown: data-access fixes, re-key onto the current view, legacy audit, mining rounds, retrain.

## Friction

- **The rig-core model shell has a fixed command vocabulary** (`rig_core.shell.COMMANDS`). I added a
  `labels carry` command (carrying a retired view's ledger onto the current build with
  `match_core.carry.ladder`) and the shell answered `unknown command`. I folded it into
  `labels migrate --carry-from BUILD`. That works, but neither model-package nor the shell docs say
  the vocabulary is closed or how a package adds a migration kind. This is a hidden constraint on
  the package's own CLI.
- **The label-rig mining step names no tool for picking candidates in bounded memory.** The
  hard-case rounds needed a per-class bottom-k over a 900k-row layer. I wrote a heap per class
  (`audit_miner/mining.py`). A `rig_core.draw` helper for streamed per-stratum bottom-k sampling
  (by seeded hash or by a score) would fit next to `stratified` and the data-access rules.
- **The checkpoint folder for LiLT training was shared across runs** (`/workspace/block-type-ckpt`,
  keyed only by fold tag). A stale checkpoint from v25 could have been resumed into v26. I fixed it
  per job with `CKPT_DIR=/workspace/job/ckpt`. The model-package trainer standard could say
  "checkpoints live in the run's own folder, never in a shared cache".

## Suggested polish

- model-package `references/data-access.md`, The check: add "a mining or draw step over a layer
  keeps a bounded candidate set per stratum (bottom-k), never the whole layer".
- rig-core shell: either document `COMMANDS` as closed in the model-package skill, with the list,
  or let a `Model` declare extra subcommands under a known verb (for example `labels <kind>`).
