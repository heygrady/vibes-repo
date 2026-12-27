# Track: workflow

**Purpose:** how work moves from ticket to final report, for one owner and many agents.
**Status:** active.

## Scope

The `work-loop` and `commit-everything` skills, the devnotes conventions and GitHub mode. Not here:
how code is laid out ([standards](standards.md)); per-repo protocols (each customer's `AGENTS.md`).

## Now

- Publish alignment across `vibes-repo`, `neat-js`, and `hexagonoids` ([project 11](../projects/11-publish-alignment/README.md), 2026-12-27, branch `feat/publish-alignment`): [ci modes](../tickets/closed/261227-workflow-publish-ci-modes.md) (`publish.ciMode`: `"auto"` | `"pr-version"`, ADR 0007) and [topological publishing, split CI auth & npmjs provenance](../tickets/closed/261227-workflow-publish-topological-and-auth.md) done; ready to commit, release, and roll out to `neat-js` and `hexagonoids`.
- CI speed from tecmo, 2026-12-10 on `chore/ci-cache-and-impact`: [warm caches on main](../tickets/open/261210-workflow-ci-cache-warm-on-main.md) (tecmo trials `cache-warm.yml` first; then template, toolchain CI reference, repo-doctor, the repos) and [test-impacted scopes a member pyproject change](../tickets/open/261210-workflow-test-impacted-pyproject-scope.md).
- Upgrade-round snags, 2026-12-06 ([ticket](../tickets/closed/261206-workflow-upgrade-round-snags.md)) on `fix/upgrade-round`: first pin in one command, Python tags by requires-python, test-impacted on 3.11+, lint rules corrected, the CI git token documented and checked. Customers pick it up at their next `vibes:upgrade`.
- Slow tests out of the fast tier, 2026-12-06 ([ticket](../tickets/open/261206-workflow-slow-tests-fast-tier.md)) on `test/fast-tier`: one real sleep, fixture rebuilds and merged ceremony runs fixed; the hook timeout ticket closed in it. Left: flow's git calls per landing.
- Lean CI, 2026-12-06 ([ticket](../tickets/closed/261206-workflow-lean-ci-one-release.md), [ADR 0004](../../docs/decisions/0004-lean-ci-one-release-run.md)): one release run per ceremony, PR-only CI with a light mode, the guide and repo-doctor rules done on `feat/lean-ci`. Customers moved (closed 2026-12-06; Actions-minutes re-tally due 2026-12-13); follow-ups done on `feat/impacted-tests`: [python tests by package](../tickets/closed/261206-workflow-python-tests-by-package.md) (`packages/test-impacted`; CI and hooks run only the tests a change reaches, the ceremony's gate stays full) and [release App](../tickets/closed/261206-workflow-release-app-still-needed.md) (dropped for `GITHUB_TOKEN`; customers move at their upgrade round).
- Git practices closed 2026-12-04 (the burndown landed; follow-ups parked): [261204-workflow-git-practices](../tickets/closed/261204-workflow-git-practices.md), [project 08](../projects/08-git-practices/README.md).

## Proven, not yet integrated

None yet.

## Backlog

- GitHub mode refined from stock-vibes' practice
  ([261106-adoption-stock-vibes](../tickets/closed/261106-adoption-stock-vibes.md)).
- Ideas worth borrowing from tone-studio (`work-session` scoped sessions, `spike-workflow`)
  ([261106-adoption-survey](../tickets/closed/261106-adoption-survey.md)).

## History

Now as of 2026-12-05, moved unchanged (newest first is not kept here; one block):

- Skills drafted 2026-11-06 and in use at football-scans
  ([261106-adoption-football-scans](../tickets/closed/261106-adoption-football-scans.md)).
- Delegation model (owner, 2026-11-06): ceremony goes to cheaper agents. Commits to Haiku
  (`commit-everything`), board and ticket upkeep to Sonnet (`board-upkeep`, new); the working agent
  stays on the work. See the `work-loop` "Delegate the ceremony" section and
  [field notes](../../docs/field-notes.md).
- Tone pass on `code-organization` and `toolchain` done 2026-11-06
  ([261106-workflow-skill-tone-pass](../tickets/closed/261106-workflow-skill-tone-pass.md)).
- Opt-in diagnostic turn (work-loop step 8, `references/diagnostics.md`), on in football-scans
  and text-geometry. Narrowed 2026-11-06: reports only when a skill got in the way, none from
  commit or board passes; `.devnotes/reports/` holds only open reports, deleted once handled
  ([261106-workflow-diagnostics-triage](../tickets/closed/261106-workflow-diagnostics-triage.md)).
- stock-vibes' GitHub flow is parked ([261106-adoption-stock-vibes](../tickets/closed/261106-adoption-stock-vibes.md)); the repo survey is decided and ticketed.
- Git practices closed 2026-12-04: the whole burndown landed (ceremony lock, history-only versioning, GitHub Releases, worker plumbing, shared-tree holds, `vibes:upgrade`, local-only mode, App token gate with `main` rulesets, flow 0.20.1 merge-after-CI fix, publish adapters). Follow-ups parked (triage 2): [Dependabot trial](../tickets/parked/261204-repo-vibes-upgrade.md), [local-only customer run](../tickets/parked/261204-flow-local-only-mode.md), [Cargo and links adapters](../tickets/parked/261204-publish-language-adapters.md); tecmo postponed ([261204-workflow-git-practices](../tickets/closed/261204-workflow-git-practices.md), [project 08](../projects/08-git-practices/README.md)).
