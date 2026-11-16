# Calibration lurch: a "round" ran three batches (football-scans, block-type block miner)

- **Skill:** vibes-model `label-rig` (`references/calibration.md`, `task-design.md`), and the
  `calibration-ladder` memory it mirrors.
- **What happened:** the owner asked to calibrate a new per-block card slowly and to "pause after
  the first batch of 5". The prep had frozen a round of 50. The agent split it into 5 + 45, ran the
  5, then ran the 45 as "the second pull": `mine run` sent all three batches (20 + 20 + 5) before
  anyone read a diagnostic. Owner: "This is huge. Not sure how we moved from 5 to 45 or why ...
  Don't do huge amounts while we're calibrating. This happens each time so I don't know what's
  wrong in the vibes-model notes and skills for calibrating a miner is telling agents to lurch
  ahead."
- **Why the docs allow it:** the rule is per batch ("never run more than one batch before the
  diagnostics of the first have been read", calibration.md:23), but rounds are sized in 50s
  everywhere ("a round of 50 is proof", "round 3 on = normal batches (10 images, 50 text)"), cards
  default `ROUND_SIZE = 50`, and the rig's `run` executes every batch of a round. "One round" reads
  as the unit to stop on, and the round silently holds several batches.
- **Proposed fix:**
  1. In calibration.md and task-design.md, say outright: while calibrating, **a round is one batch**
     (draw size == batch size), one batch per stop, until the owner calls the guide stable; "normal
     batches" means batch size, never more batches per stop. A frozen round larger than one batch
     is re-drawn, not run.
  2. In rig-core, have `run` on a DRAFT card refuse a round with more than one batch unless told
     `--batches all` (or the card declares itself out of calibration). Optional, but it makes the
     rule mechanical.
- **Already done here:** card 5.29-block's `ROUND_SIZE` is 20 (= `BATCH_SIZE`), with the owner's
  words; the memory has the rule.
