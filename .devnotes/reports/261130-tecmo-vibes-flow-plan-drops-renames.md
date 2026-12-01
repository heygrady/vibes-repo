# vibes-flow commit --plan drops staged deletions and rename sources (tecmo, 2026-11-30)

- **Skill/tool:** `commit-everything` via `yarn vibes-flow commit --plan/--apply`.
- **What happened:** in tecmo-super-bowl, a move of 11 files from `tools/scouting-report-mining` into `packages/stat-reading-model` (plus 3 staged deletions) produced a plan whose groups listed the new paths but not the rename sources or the staged deletions. `--apply` was refused (the plan had no messages for the two big groups); the Haiku delegate committed by hand with `git commit -- <paths>`, adding the sources and deletions itself.
- **Expected:** the plan groups a rename's source with its destination (or into the destination's package group) and includes staged deletions, so a cross-package move lands whole in one commit.
- **Also seen today in tecmo:** a bare `.gitignore` rule (`reference/`) silently hid a new package folder (`features/reference/`) from the plan; `--apply` failed and the delegate anchored the rule. A plan warning for tracked-path candidates matched by an ignore rule would surface this earlier.
