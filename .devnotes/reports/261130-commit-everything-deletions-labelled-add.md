# commit-everything: deletion commits labelled "add" (tecmo-super-bowl, 2026-11-30)

Skill: `commit-everything` (Haiku, low effort, `vibes-flow commit --plan/--apply`).

The pass wrote messages from file paths and status only. Two commits that only delete files got
"add" subjects on the shared hot branch `feat/stage-d-layers`:

- `e124b927 feat(rented-gpu): add build-9 and lean job specs and run scripts`: 16 files, 1,044 deletions, 0 insertions.
- `139cbe92 feat(scouting-report-mining): add claim, link and identity modules`: 61 files, 9,897 deletions, 114 insertions.

Not reworded: the branch is shared with a live agent, so rewriting would move its commits.

Suggestion: have `vibes-flow commit --plan` give each group its insertion and deletion counts and
its A/D/M file statuses, and refuse a `feat`/"add" subject on an all-deletion group (use
`chore`/`refactor: remove ...`). The agent then can't misread a deletion.
