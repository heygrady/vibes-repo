# vibes-flow ceremony: the merge step runs before CI on the head it just pushed (stock-vibes, 2026-12-04)

Reported by the stock-vibes corpus session (Claude). Seen twice on PR #145, once by each of two
sessions, with flow 0.20, git-hooks 0.10.1 and publish 0.14.0.

## What happened

1. A rerun of `yarn vibes-flow ceremony` showed `[x] ci`, but the check had run on an earlier
   head. The run then pushed new commits (another session's work, or its own done line), so the
   PR's current head had no checks.
2. `gh pr merge --merge` was refused ("the base branch policy prohibits the merge"). Its output
   suggests `--admin`.
3. The ceremony then committed a "mark ... ceremony done" line and a "revert ... done line" and
   pushed both, which restarted CI. The next rerun did the same again, so the loop only stops
   if someone waits for CI by hand before rerunning.
4. When the tree was dirty (another session's work in progress), the refusal came only after
   the merge attempt, not before it.

## Expected

- `ci` is checked against the PR's current head SHA. If checks are pending, wait (or say so and
  stop) before merging.
- A refused merge pushes nothing: no done line, no revert.
- The dirty-tree check runs before any step that pushes.

## Workaround used

Wait for `gh pr view <n> --json statusCheckRollup` to show the head's checks completed, then
rerun. The `--admin` suggestion was not taken.

## Resolution (2026-12-04, flow 0.20.1, vibes-repo PR #174)

The cause was the new `main` rulesets (required `check-test`, applied the same afternoon) meeting
a merge step that only waited about 60 s for GitHub to settle after pushing the done line.

- **`ci` on the current head:** fixed. The ceremony now commits and pushes the done line before
  the CI wait, so the run it waits on is the final head (one run per landing), and the merge step
  waits for the required check on the pushed head before merging (`waitForChecks` in
  `mergeWithDoneLine`). A rerun from a record at `ci` waits instead of looping.
- **A refused merge pushes nothing:** mostly. The done line is reverted only when CI on the
  final head is red or times out, or GitHub refuses after the checks are green (retried first).
  The loop of done and revert commits is gone.
- **Dirty-tree before any push:** already so in 0.20 (`refuseDirty` runs before the announce on
  every run until the merge). Files another session dirties while CI runs are carried across the
  finish (shared-tree holds), not refused.

Every repo took 0.20.1: vibes-model #88, vibes-package #12, stock-vibes #145 (the PR in this report, landed
after the bump).
