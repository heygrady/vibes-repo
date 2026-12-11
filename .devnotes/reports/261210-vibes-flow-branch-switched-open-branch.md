# vibes-flow branch opened a second branch over an open, dirty one

From vibes-repo ticket `261210-standards-allowlist-ratchets-in-code-rules` (2026-12-10).

## What got in the way

- **`vibes-flow branch` switched the shared tree away from an open hot branch.** At about 20:15
  `yarn vibes-flow branch feat/code-rules-patterns ...` opened the branch and wrote its BRANCH
  OPEN line, committed only on that branch. At 20:21 another session ran `vibes-flow branch
  docs/test-doctor-slow-link ...`, which opened from `origin/main` and checked it out, carrying
  this session's uncommitted code-rules work onto it. `origin/main`'s log had no BRANCH OPEN line
  for the first branch (that line lives on the branch), so the check that should refuse a second
  branch could not see it. Proposal: `branch` refuses when the current branch is a `<type>/<slug>`
  feature branch other than `main` (or when any unmerged local feature branch has a BRANCH OPEN
  commit), and tells the caller to commit on the open branch.
- **Result:** the patterns work landed on `docs/test-doctor-slow-link` (fine), and
  `feat/code-rules-patterns` (one log commit, local and origin) is stale; deleted by hand or at
  the ceremony.
- **Related:** `code-rules baseline --adopt` (new) records a new pattern rule's debt; built-in
  rules still have only `--init --force` for a step change such as a package split
  (`261210-tecmo-dual-language-split-deep-imports.md`). `--adopt` could grow to take a built-in
  rule plus a path scope if that report's case recurs.
