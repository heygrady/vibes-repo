---
title: "Flow commit plan: a cross-package move is split in two; ignore rules hide new folders"
status: open
track: workflow
created: 2026-12-03
updated: 2026-12-03
---

From tecmo-super-bowl (report, 2026-11-30): a move of 11 files from `tools/scouting-report-mining`
into `packages/stat-reading-model`, plus 3 staged deletions, came out of `vibes-flow commit --plan`
as groups listing the new paths "but not the rename sources or the staged deletions"; the Haiku
delegate committed by hand. Diagnosis: partly a **design choice**, partly **unverified**.

- **The split is deliberate** (0fecfa7, 2026-11-09: "a deletion belongs to the folder it left"): a
  rename's old path goes to the source package's group, its new path to the destination's. That
  keeps each package's commits (and its changeset) whole, but a move committed in two halves loses
  git's rename tracking (`git log --follow` stops at the move). tecmo expected the move to land
  whole in one commit. The two policies conflict; the owner picks one.
- **"Sources dropped" is not reproduced.** The plan lists `from` paths (groups.ts) and staged
  deletions (porcelain `D`). In tecmo `--apply` was refused because two groups had no message,
  which may be what read as missing. Reproduce with a whole-package move (the source folder
  stops being a workspace: its paths then fall to `repo`) before changing code.
- **A bare `.gitignore` rule** (`reference/`) hid a new package folder (`features/reference/`) from
  the plan. Proposal: a plan warning for an untracked folder under a workspace that an ignore rule
  matches (`git check-ignore -v`).

## Done when

- [ ] Owner decides: a cross-package move lands whole (destination's group) or split (today).
- [ ] The whole-package move case reproduced in a test; fixed if paths go missing.
- [ ] The ignore-rule warning, or a decision not to.

## Log

- 2026-12-03: filed from the reports sweep (`261130-tecmo-vibes-flow-plan-drops-renames`). The
  same report's sibling, deletions labelled "add", is fixed (plan marks `deletesOnly`; `--apply`
  refuses a feat/add header on it).
