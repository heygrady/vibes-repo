---
title: "Git practices: local-first release branches, GitHub release automation, conventional commits, automated changesets"
status: closed
track: workflow
created: 2026-12-04
updated: 2026-12-04
---

Review of how vibes-repo, vibes-model and vibes-package use git, against the owner's four goals,
with a four-phase plan. Owner's words, goals and phases:
[projects/08-git-practices](../../projects/08-git-practices/README.md).

## Done when

One ticket per box, in the order of the 2026-12-04 re-file (one branch and PR each):

- [x] [261204-flow-ceremony-lock](../closed/261204-flow-ceremony-lock.md)
- [x] [261204-flow-git-doc-drift](../closed/261204-flow-git-doc-drift.md)
- [x] [261204-publish-history-only-versioning](../closed/261204-publish-history-only-versioning.md)
- [x] [261204-publish-github-releases](../closed/261204-publish-github-releases.md)
- [x] [261204-workers-commit-plumbing](../closed/261204-workers-commit-plumbing.md): live probe passed
- [x] [261204-flow-shared-tree-holds](../closed/261204-flow-shared-tree-holds.md)
- [x] [261204-repo-vibes-upgrade](../parked/261204-repo-vibes-upgrade.md): the command landed; Dependabot parked (follow-up). Prerequisite [261203-repo-doctor-link-pin-every-declarer](../closed/261203-repo-doctor-link-pin-every-declarer.md)
- [x] [261203-flow-commit-cross-package-moves](../closed/261203-flow-commit-cross-package-moves.md)
- [x] [261204-flow-done-commit-trailer](../closed/261204-flow-done-commit-trailer.md)
- [x] [261204-flow-local-only-mode](../parked/261204-flow-local-only-mode.md): built; customer run parked (follow-up): folds in 261108-standards-local-repos-feature-branch (closed)
- [x] [261204-gh-app-token-ci-gate](../closed/261204-gh-app-token-ci-gate.md): folds in [261121-version-pr-ci-startup-failure](../closed/261121-version-pr-ci-startup-failure.md)
- [x] [261204-publish-language-adapters](../parked/261204-publish-language-adapters.md): publish node/uv cleanup landed; Cargo and repo-doctor links parked (follow-up)

Follow-ups, open and not blocking (parked, with the reason in each ticket):
[261204-repo-vibes-upgrade](../parked/261204-repo-vibes-upgrade.md) (Dependabot trial needs the owner),
[261204-flow-local-only-mode](../parked/261204-flow-local-only-mode.md) (customer run waits for a repo
with no remote), [261204-publish-language-adapters](../parked/261204-publish-language-adapters.md)
(Cargo waits for a Rust repo).

Postponed, in tecmo (not edited from here, its catch-up ticket links this project):
[261204-vibes-tooling-catch-up](../../../../_fun/tecmo-super-bowl/.devnotes/tickets/open/261204-vibes-tooling-catch-up.md).

## Log

- 2026-12-04: filed from the inventory and plan reports on branch `docs/git-practices`.
- 2026-12-04: Owner to decide: plan items 5 (drop per-commit changeset commits), 7 (required CI
  checks via a GitHub App token) and 10 (scoped relay commits versus driver-owned).
- 2026-12-04: Item 5 decided yes (owner), widened to dropping the changesets compatibility layer:
  [261204-publish-history-only-versioning](../closed/261204-publish-history-only-versioning.md) (replaces
  item 1's `treeKey` exclusion). Follow-up:
  [261204-publish-language-adapters](../parked/261204-publish-language-adapters.md) (node, uv, then Cargo).
  To integrate into the plan and the project README.
- 2026-12-04: burndown filed as seven child tickets (the boxes above); owner decided items 5, 7
  and 10 yes. Order and decisions in the project README.
- 2026-12-04: Filed [261204-flow-ceremony-lock](../closed/261204-flow-ceremony-lock.md) at the top of the
  burndown (owner). Burndown started: one ticket at a time, re-assessed after each.
- 2026-12-04: Burndown so far: ceremony lock (flow 0.12), doc drift and history-only versioning
  (PR #142), shared commit check with scopes and subject case (PR #144, owner: stock-vibes drops
  commitlint, "integrating this with our tool"); consumers migrated (vibes-model #82,
  vibes-package #9, vibes-repo-example #2, tecmo and stock-vibes on their shared branches).
  Owner approved the CI pending-versions summary step (with ticket 3). Learned: a session can hold
  work uncommitted on purpose (stock-vibes-a3: market-store on a local vibes-store link), and the
  whole-tree commit pass has no way to know; agents apply a trimmed plan by hand. Candidate: a
  declared path hold (`vibes-flow hold --paths`) that `commit --plan` leaves out. `--plan` also runs
  `yarn fmt` over the whole tree, held files included.
- 2026-12-04: burndown re-filed. Tickets 0-3 landed and closed (ceremony lock, doc drift, history-only
  versioning, GitHub Releases); the workers ticket landed (rig-core 0.19, flow `--paths`, thin
  relays, pinned in stock-vibes) and stays open for one live probe. Owner decisions, 2026-12-04:
  (1) new ticket [261204-flow-shared-tree-holds](../closed/261204-flow-shared-tree-holds.md): "Add some policy
  there that is very low waste as far as token count or need to coordinate. The tickets and commit
  history say what's happening. The fact that a file has other edits isn't so mysterious and then
  hints at the protocol to follow from there. Use the system wide comms as a last resort but do it
  if you need it to draw attention to the module/feature/package lock system that you all adopt to
  make it clear who is actively working and how long the lease is so it's easy to share. But also
  that this super formal file locking is just when it helps and usually not worth worrying about
  unless there's a system message or something in the logs."; (2) new ticket
  [261204-repo-vibes-upgrade](../parked/261204-repo-vibes-upgrade.md): the consumer pass is a ceremony, not a
  migration, shipped as one command, then a Dependabot trial on one repo; (3) local-only mode
  stays, smaller: remote none through `branch` and `ceremony`, and `finish` takes the ceremony lock;
  (4) the App token gate is unchanged; (5) language adapters shrink to the node/uv cleanup, Cargo
  parked until a Rust repo exists; (6) tecmo is postponed (owner: "there is a lot of overdue
  refactoring that needs done before it's fully on spec anyway"), its catch-up ticket is in tecmo.
  New order: worker probe, shared-tree holds, vibes upgrade, local-only mode, App token gate,
  trimmed adapters.
- 2026-12-04: the worker probe passed in stock-vibes (a terra turn, one scoped commit, an unrelated draft left alone); workers-commit-plumbing closed.
- 2026-12-04: older git tickets folded in (owner, "Yes"): link-pin-every-declarer (prerequisite of vibes-upgrade), cross-package moves (own row), local-repos-feature-branch (closed into local-only mode: its template customer was renamed vibes-repo-example, on GitHub), version-pr-ci-startup-failure (with the App token gate; front matter fixed). New ticket 261204-flow-done-commit-trailer (stock-vibes PR #133; header limit 72 vs 100 awaits the owner). 261109-flow-ceremony-automation not folded: its brand-hook item moved to the brand extension point, but three items of its own remain.
- 2026-12-04: the App token gate is live: version PRs are opened by `app/heygrady-vibes-release` with check-test SUCCESS (vibes-repo #173, stock-vibes #146); the owner applied `main` rulesets requiring check-test in vibes-repo, vibes-model, vibes-package and stock-vibes.
- 2026-12-04: the rulesets broke the ceremony's merge: it merged before the required check ran on the done commit ([report](../../reports/261204-stock-vibes-ceremony-merge-before-ci.md)). Fixed in flow 0.20.1 (vibes-repo PR #174) and rolled to every repo (vibes-model #88, vibes-package #12, stock-vibes #145).
- 2026-12-04: `vibes:upgrade` now bumps through `repo-doctor up` (external `@heygrady` deps only), and `gh secrets` exempts RELEASE_APP_KEY (PR #174). The `repo-doctor up` command shipped typed `fix`, a patch bump for a new command: noted, no action.
- 2026-12-04: closed. Everything in the burndown landed on 2026-12-04; evidence is in each child ticket's log. Three tickets stay open with only parked or later boxes, off the burndown as follow-ups: repo-vibes-upgrade, flow-local-only-mode, publish-language-adapters. Tecmo's catch-up ticket (postponed) is linked. Outcome in the project README.
