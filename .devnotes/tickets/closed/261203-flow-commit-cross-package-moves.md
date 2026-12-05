---
title: "Flow commit plan: a cross-package move is split in two; ignore rules hide new folders"
status: closed
track: workflow
created: 2026-12-03
updated: 2026-12-04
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

Burndown: in [08-git-practices](../../projects/08-git-practices/README.md), after
[261204-repo-vibes-upgrade](../parked/261204-repo-vibes-upgrade.md); parent
[261204-workflow-git-practices](../closed/261204-workflow-git-practices.md). Checked 2026-12-04: no
whole-package-move test in `packages/flow/tests/features/commit` and no `check-ignore` in
`packages/flow/src`, so both open boxes stand; the split is still deliberate (`groups.ts`).

## Done when

- [x] Owner decides: a cross-package move stays split (today's behavior). Superseded 2026-12-04: one group (below).
- [x] The whole-package move case reproduced in a test; fixed if paths go missing.
- [x] The ignore-rule warning, or a decision not to.

## Log

- 2026-12-03: owner, on whole vs split: "It's really not a big deal either way. To the extent
  that this is easier on the autogenerating change log it might be better as two commits." It is:
  each half carries its own package's scope, so both changelogs record the move. Split stays; no
  code change. Left: the whole-package repro and the ignore-rule warning.
- 2026-12-03: filed from the reports sweep (`261130-tecmo-vibes-flow-plan-drops-renames`). The
  same report's sibling, deletions labelled "add", is fixed (plan marks `deletesOnly`; `--apply`
  refuses a feat/add header on it).
- 2026-12-03: second repro from stock-vibes (report `261203-stock-vibes-work-loop-ceremony-log-path`):
  a staged `git mv` of a ticket (`open/` -> `parked/`), one package, sent the Haiku pass around
  `commit --apply`, since the plan/apply step does not keep a staged rename as one unit. Same
  root as the "rename sources" half above: a staged rename should be one group, both paths.
- 2026-12-04: folded into the git-practices burndown as its own row (owner, "Yes"). Still open: the whole-package repro and the staged-rename-as-one-unit case, and the ignore-rule warning.
- 2026-12-04: fixed on feat/cross-package-moves. (1) Both sides of a rename go in the destination's group (one commit, scope of the destination, type `refactor`, both paths): git keeps the rename and each commit builds; supersedes the 2026-12-03 split (a plain deletion still stays with the folder it left). The whole-package repro (`git mv tools/old packages/moved`) lost no paths: the sources were listed, in the old folder's group or `repo`; only the split showed. (2) The ignore case: porcelain never lists ignored files, so git itself would not commit them, and the plan was already "what git commits"; what was missing was a word. The plan now has `ignored` (`{ path, rule }` from `ls-files -o -i --exclude-standard --directory` and `check-ignore -v`; build output and caches skipped) and a stderr line. Tests: `tests/features/commit/moves.test.ts`.
- 2026-12-04: owner, on one commit vs the split: "That's sensible, yes?" (agreed): one refactor commit, scope of the destination, replaces the 2026-12-03 split.
