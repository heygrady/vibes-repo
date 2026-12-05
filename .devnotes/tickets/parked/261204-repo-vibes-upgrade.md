---
title: "repo: one command for the consumer upgrade pass (vibes:upgrade), then try Dependabot"
status: parked
track: workflow
created: 2026-12-04
updated: 2026-12-04
---

Reopen: the owner wants the Dependabot trial (needs CI and a registry token to try grouped `@heygrady/*` PRs against GitHub Packages and the uv git-tag pins).

Burndown of [08-git-practices](../../projects/08-git-practices/README.md), after
[261204-flow-shared-tree-holds](../closed/261204-flow-shared-tree-holds.md). Parent:
[261204-workflow-git-practices](../closed/261204-workflow-git-practices.md).

Owner (2026-12-04): the consumer pass is a ceremony, not a migration:
`yarn up '@heygrady/*' && yarn repo-doctor pin --latest && yarn pkg-doctor skills`, then
`yarn repo-doctor check && yarn check && yarn test` and fix what comes up. Ship it as one command
(a `vibes:upgrade` script in the template and the repos, or a repo-doctor subcommand:
implementer's call); the cross-repo skill's consumer bump says so. Follow-up step, same ticket:
try Dependabot on one repo for grouped `@heygrady/*` PRs. Owner approved the direction.

Prerequisite: [261203-repo-doctor-link-pin-every-declarer](261203-repo-doctor-link-pin-every-declarer.md)
(`link` and `pin --latest` miss some declaring workspaces; folded in 2026-12-04). The upgrade
command is `pin --latest` first, so fix that bug before the command ships.

## Why

Each consumer bump is rediscovered by hand, and repos fall behind (tecmo is postponed for exactly
that). A fixed sequence is cheap to run and cheap to read.

## Plan

0. Land the prerequisite above.
1. One command for the sequence above, in vibes-repo-example (the template) and each repo, or a
   `repo-doctor` subcommand; it stops at the first red step and says which. The check, gate and
   tests after it stay a human or agent's fix loop.
2. The cross-repo skill's consumer bump section names the command.
3. **Dependabot trial on one repo:** grouped `@heygrady/*` PRs. Questions to answer with a real
   run: does it reach the private GitHub Packages registry, and the uv git-tag pins with
   `subdirectory`? Record the result; adopt or drop.

## Done when

- [x] Prerequisite closed: [261203-repo-doctor-link-pin-every-declarer](261203-repo-doctor-link-pin-every-declarer.md).
- [x] The command exists and runs the sequence in at least vibes-repo-example and stock-vibes (flow-tested in both; the script copy in each other consumer lands in that repo's next bump).
- [x] The cross-repo skill's consumer bump says to run it.
- [ ] Parked: needs the owner (CI and a registry token). Dependabot tried on one repo; the answer to both registry questions recorded here, with a
      decision to adopt or drop.

## Log

- 2026-12-04: filed from the owner's call above; third in the new order.
- 2026-12-04: linked 261203-repo-doctor-link-pin-every-declarer as a prerequisite (owner, "Yes": the upgrade leans on `pin --latest`).
- 2026-12-04: prerequisite closed (quoted-key bug in `tableKeys`). Command: a `vibes:upgrade` root script in this repo's package.json, not a `repo-doctor upgrade` subcommand: the three steps stay visible and each stops the chain at its own red (`&&`), and a subcommand would shell out to `yarn up` and `pkg-doctor` for no gain. It prints what moved (each step reports) and ends naming `yarn repo-doctor check && yarn check && yarn test`. Cross-repo skill's consumer bump updated. Not done: the same script in vibes-repo-example (the template, a separate repo; handoff) and a run in stock-vibes; vibes-repo's own `@heygrady/*` are all `workspace:*`, so `yarn up` there was not run on the hot branch. Dependabot trial untouched (needs the owner).
- 2026-12-04: first live run in vibes-repo-example (PR #4): six packages moved, pins and skills already current, every gate green, no fixes. Owner: "That's smart to upgrade the example repo as standard process to spot upgrade issues"; the cross-repo skill now says the example goes first. Seen: yarn YN0086 (peer deps met by dependencies), unexplained; `commit --plan` printed non-JSON text before the JSON on stdout, so a parser reading the plan trips.
- 2026-12-04: consumer pass in stock-vibes: `yarn up '@heygrady/*'` also matched the repo's own `@heygrady/*` workspaces (`workspace:*`): YN0027 "multiple possible upgrade strategies" and "Errors happened when preparing the environment" (external packages still moved). `yarn up` has no exclude flag, so a script one-liner cannot do it cleanly; added `repo-doctor up [scope] [--list]` (`src/deps/external.ts`, `src/commands/up.ts`): collects the scope's deps declared by the root or a workspace that are not a workspace and not a `workspace:` range, and runs `yarn up <those names>` (never a bare `yarn up`). The script's step 1 is now `yarn repo-doctor up '@heygrady/*'`; three steps still visible. Tests in `tests/deps/external.test.ts`. Consumers copy the script (vibes-repo-example, vibes-model, vibes-package, stock-vibes); a consumer's first run needs the new repo-doctor: `yarn up @heygrady/repo-doctor` once by hand.
- 2026-12-04: `vibes:upgrade` now bumps through `repo-doctor up` (external `@heygrady` deps only), PR #174. The `repo-doctor up` command shipped typed `fix` (a patch bump for a new command): noted, no action. Open box parked: the Dependabot trial needs the owner (CI and a registry token). The consumers' script copy (`yarn repo-doctor up '@heygrady/*'` as step 1) happens in each repo's next bump. Ticket stays open as a follow-up; the git-practices parent is closed.
- 2026-12-04: parked (triage 2): every box left is parked on a condition, no work is waiting. Reopen: the owner wants the Dependabot trial (needs CI and a registry token to try grouped `@heygrady/*` PRs against GitHub Packages and the uv git-tag pins).
