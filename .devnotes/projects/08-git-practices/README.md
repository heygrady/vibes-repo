# 08: git practices, local first and GitHub when it is on

Track: [workflow](../../tracks/workflow.md). Ticket (closed):
[261204-workflow-git-practices](../../tickets/closed/261204-workflow-git-practices.md). Status:
closed 2026-12-04; the whole burndown landed, three follow-ups stay open (see Outcome).

## Outcome

Closed 2026-12-04. Against the owner's four goals:

1. **Local git practices without GitHub:** `vibes-flow branch` and `ceremony` honor `publish.remote:
   "none"` (local `--no-ff` merge, no fetch or push), `finish` takes the ceremony lock, and holds
   and scoped commits make a shared tree workable; the real-customer run is parked.
2. **GitHub CI release automation:** GitHub Releases come from `vibes-publish ci`, version PRs are
   opened by an App token with check-test passing, `main` rulesets require check-test in four repos,
   and flow 0.20.1 stopped the ceremony merging before that check.
3. **Conventional commits by package:** one shared commit check (with scopes), a done-commit
   trailer, scoped `--paths` commits, and cross-package moves kept as one unit.
4. **Automated changesets, even for Python:** versions come from git history alone (no changesets
   layer, [ADR 0003](../../../docs/decisions/0003-versions-from-git-history.md)), through node and
   uv adapters in publish; `vibes:upgrade` runs the consumer bump through `repo-doctor up`.

Follow-ups, open and not blocking: [Dependabot trial](../../tickets/parked/261204-repo-vibes-upgrade.md)
(needs the owner: CI and a registry token; consumers copy the script in their next bump), the
[local-only customer run](../../tickets/parked/261204-flow-local-only-mode.md) (waits for a repo with
no remote), [Cargo and repo-doctor link adapters](../../tickets/parked/261204-publish-language-adapters.md)
(wait for a Rust repo; links stay as separate files). Tecmo's
[catch-up](../../../../_fun/tecmo-super-bowl/.devnotes/tickets/open/261204-vibes-tooling-catch-up.md)
is postponed.

## Why

Owner, 2026-12-04: "Overall we like our workflow but there are undoubtedly odd things we're doing
that are inefficient or not the best way to do it. We broadly want to follow the PR release
workflow with hot local branches and as much of the release ceremony automated as possible. We may
be missing an opportunity to make our source control policies aligned and our tooling instructions
on spec. I think our commit everything command is directionally correct and has been working well
for me as far as being effective. We've been using the release process as well. The story for
committing through cross-cli sub-agents is not yet smooth and we've been fighting the rig a
little bit."

## Goals

1. Local git practices and release branches even without GitHub and PRs; the GitHub ceremony is
   optional.
2. Full GitHub CI release automation when GitHub is enabled (GitHub Packages, tags, Actions).
3. Conventional commits by package.
4. Fully automated changesets, even for Python.

## Reports

- [261204-git-inventory](reports/261204-git-inventory.md): how vibes-repo, vibes-model and
  vibes-package use git today (hydrogen, low tier).
- [261204-git-plan](reports/261204-git-plan.md): review against the goals and mainstream
  practice, and the four-phase plan (neon, medium effort). The driver spot-checked its claims: no
  `@changesets/cli` installed, no GitHub Releases created, the commit-msg hook off by default,
  kept changesets recomputed from git in `planVersions`.

## Phases

1. **Quick fixes and doc drift**: post-commit stops busting the pre-commit gate cache, commit-msg
   on with one Conventional Commits parser, stale docs and CLI seams reconciled.
2. **Real local-only mode and clean changesets**: `publish.remote: "none"` (or no remote) wired
   through `vibes-flow` (ceremony still assumes GitHub); decide on dropping the per-commit
   `chore(<folder>): update changeset` commits (item 5).
3. **Full GitHub CI release automation**: GitHub Releases from `vibes-publish ci`; optional
   server-side required checks on `main` through an App token (item 7); one `ci.yml` across repos.
4. **Smooth cross-CLI worker commits**: tree-diffing and the commit request move from relay
   prompts into `rig_core.worker`; scoped commits for relays versus driver-owned commits
   (item 10).

Detail, evidence and file references: [the plan](reports/261204-git-plan.md).

## Burndown

One branch and PR per ticket, in this order (re-filed 2026-12-04; all landed, items 3, 6 and 8 keep parked boxes as follow-ups). The vibes-repo ones run one at a
time, because they share publish and flow. Landed and closed: the
[ceremony lock](../../tickets/closed/261204-flow-ceremony-lock.md),
[doc drift](../../tickets/closed/261204-flow-git-doc-drift.md),
[history-only versioning](../../tickets/closed/261204-publish-history-only-versioning.md) and
[GitHub Releases](../../tickets/closed/261204-publish-github-releases.md).

1. [261204-workers-commit-plumbing](../../tickets/closed/261204-workers-commit-plumbing.md): landed
   (rig-core 0.19, flow `--paths`, thin relays, pinned in stock-vibes); the live probe passed in
   stock-vibes (one scoped commit, an unrelated draft left alone); closed.
2. [261204-flow-shared-tree-holds](../../tickets/closed/261204-flow-shared-tree-holds.md): the
   shared-tree policy, an optional lease (`hold`), `finish` carrying others' dirty files, a scoped
   `--plan` formatting only its paths.
3. [261204-repo-vibes-upgrade](../../tickets/parked/261204-repo-vibes-upgrade.md): the consumer
   upgrade as one command, then a Dependabot trial on one repo. Prerequisite:
   [261203-repo-doctor-link-pin-every-declarer](../../tickets/open/261203-repo-doctor-link-pin-every-declarer.md)
   (`pin --latest` misses some declarers; the upgrade leans on it).
4. [261203-flow-commit-cross-package-moves](../../tickets/closed/261203-flow-commit-cross-package-moves.md):
   the plan splits a move across packages (a staged rename should be one unit); ignore rules hide
   new folders.
5. [261204-flow-done-commit-trailer](../../tickets/closed/261204-flow-done-commit-trailer.md): flow
   marks its own commits with a trailer and matches that, any subject; the 72 or 100 header limit
   is the owner's.
6. [261204-flow-local-only-mode](../../tickets/parked/261204-flow-local-only-mode.md): smaller:
   `publish.remote: "none"` through `branch` and `ceremony`, and `finish` takes the ceremony lock.
   Folds in the closed [261108-standards-local-repos-feature-branch](../../tickets/closed/261108-standards-local-repos-feature-branch.md).
7. [261204-gh-app-token-ci-gate](../../tickets/closed/261204-gh-app-token-ci-gate.md): unchanged;
   folds in [261121-version-pr-ci-startup-failure](../../tickets/closed/261121-version-pr-ci-startup-failure.md)
   (same root cause).
8. [261204-publish-language-adapters](../../tickets/parked/261204-publish-language-adapters.md):
   trimmed to the node/uv cleanup (`packages.ts`, `dependents.ts`, the `uvLock` step in
   `version.ts`); Cargo parked until a Rust repo exists.

Folded in 2026-12-04 (owner, "Yes": closing project 08 leaves no git loose ends). Not folded:
[261109-flow-ceremony-automation](../../tickets/closed/261109-flow-ceremony-automation.md) keeps
three items of its own (see its log); its brand-hook item moved to
[261109-standards-brand-extension-point](../../tickets/open/261109-standards-brand-extension-point.md).

Postponed: tecmo, see its
[catch-up ticket](../../../../_fun/tecmo-super-bowl/.devnotes/tickets/open/261204-vibes-tooling-catch-up.md).

## Owner decisions, 2026-12-04

- Item 5, drop the per-commit changeset commits: yes (widened to history-only versioning).
- Item 7, required CI through an App token: "Ok. This is easy to set up if this is helpful and
  recommended." Ready, sequenced after GitHub Releases.
- Item 10, scoped relay commits: yes, after item 9.
- New ticket, now first: shared-tree holds. Owner: "Add some policy there that is very low waste
  as far as token count or need to coordinate. The tickets and commit history say what's
  happening. The fact that a file has other edits isn't so mysterious and then hints at the
  protocol to follow from there. Use the system wide comms as a last resort but do it if you need
  it to draw attention to the module/feature/package lock system that you all adopt to make it
  clear who is actively working and how long the lease is so it's easy to share. But also that this
  super formal file locking is just when it helps and usually not worth worrying about unless
  there's a system message or something in the logs." Why: sessions hold work uncommitted on
  purpose (stock-vibes-a3, market-store on a local link) and a ceremony's `finish` could not switch
  the tree while another session's files were dirty (stock-vibes, 2026-12-04).
- New ticket, second: vibes upgrade. The consumer pass is a ceremony, not a migration; ship it as
  one command; then try Dependabot on one repo for grouped `@heygrady/*` PRs (private GitHub
  Packages registry? uv git-tag pins with subdirectory?). Direction approved.
- Local-only mode stays, smaller: `publish.remote: "none"` through `branch` and `ceremony`, and
  `finish` takes the ceremony lock. Third.
- App token CI gate unchanged. Fourth.
- Language adapters shrink to the node/uv cleanup; the Cargo spike is parked until a Rust repo
  exists. Fifth.
- tecmo is postponed (owner: "there is a lot of overdue refactoring that needs done before it's
  fully on spec anyway").
