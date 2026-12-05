# Ceremony tries to merge before the PR's CI has run, then churns

- Repo: stock-vibes, flow 0.20.0 (git-hooks 0.10.1, publish 0.14.0). Date: 2026-12-05.
- Skill/tool: `work-loop` GitHub mode, `vibes-flow ceremony` (land).

## What happened

Pushed seven commits to the hot branch (`docs/feeds-board-upkeep`, PR #145), then ran
`yarn vibes-flow ceremony`. It wrote and pushed the done line, ran `gh pr merge 145 --merge`
while the new head's CI was still running (the previous head's run was cancelled by the push), got
"the base branch policy prohibits the merge", pushed a revert of the done line, and exited 0
with that error as its last output. Each attempt pushes twice, so CI restarts and the next
attempt meets the same state. The other session on the tree hit the same loop several times
earlier the same day.

## Expected

Land waits for the PR's required checks on the current head (`gh pr checks --watch` or the run
for `headSha`) before writing the done line or merging; a policy refusal exits non-zero without
pushing anything.

## Workaround

`gh run watch <run for the head> --exit-status`, then rerun the ceremony.
