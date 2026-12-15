# Ceremony finish: an unclear refusal when local main carries unpushed commits

From tecmo-super-bowl's appearance session, 2026-12-15, landing `fix/name-failing-tests` (PR #264).

**What happened.** Local `main` held two unpushed devnotes commits (`docs(devnotes): standards
scheduler host disk hygiene ticket`, `extend 5090 disk hygiene ticket`). `vibes-flow branch`
opened the fix from `origin/main`, the ceremony merged and released, then `finish` stopped with:

    vibes-flow: git merge -q --ff-only origin/main failed: fatal: Not possible to fast-forward, aborting.

`vibes-flow status` before the branch had said `tree: 0 dirty, 2 unpushed` on `main`, so the
state was known; the refusal at the end did not name it.

**What fixed it.** `git rebase origin/main` on `main` (the two commits are local-only devnotes),
then `yarn vibes-flow ceremony` again finished and cleaned up.

**Suggested.** `finish` (`toMain`) names the cause and the fix: "main has N commits not on
origin/main (<subjects>); rebase them (`git rebase origin/main`) and rerun the ceremony", or
rebases local-only commits itself when they rebase cleanly. `branch` could warn when it opens
from `origin/main` while local `main` is ahead.
