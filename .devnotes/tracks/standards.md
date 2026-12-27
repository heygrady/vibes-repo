# Track: standards

**Purpose:** the code organization and toolchain every customer shares, and the shared tools that
check them. **Status:** active.

## Scope

The `code-organization` and `toolchain` skills; shared packages and tools (first: code-rules);
how packages are shared across repos (yarn link; the Python answer). Not here: the work loop
([workflow](workflow.md)).

## Now

- 2026-12-27: publish alignment domain review ([project 11](../projects/11-publish-alignment/README.md), branch `feat/publish-alignment`): all `vibes-repo` prerequisites done — [packed-artifact verification](../tickets/closed/261227-standards-packed-artifact-verification.md) (`vibes-publish verify`), [standalone @heygrady/publish contract](../tickets/closed/261227-standards-publish-standalone-contract.md) (`vibes-publish check-commit`, `docs/standalone.md`), and [node yarn.lock refresh](../tickets/closed/261227-standards-publish-node-lockfile-refresh.md) cancelled. Follow-up filed: [make vibes-* packages public on GitHub Packages](../tickets/open/261227-standards-vibes-packages-public-readiness.md) (never npmjs).
- 2026-12-15: 5090 disk hit 92% (uv link mode, cache clean, free-space floor in the scheduler): [261215-standards-scheduler-host-disk-hygiene](../tickets/closed/261215-standards-scheduler-host-disk-hygiene.md) (closed 2026-12-26).
- 2026-12-14: scheduler trust key hashes raw spec bytes, owner calls it a bug; fix plus a server-job path (owner picks): [261214-standards-scheduler-trust-spec-digest](../tickets/open/261214-standards-scheduler-trust-spec-digest.md).
- 2026-12-10: code-rules `patterns` rule kind, `baseline --adopt` and `off` `keys` built on `feat/code-rules-patterns`; waiting on the code-rules release, then the tecmo port (owner runs it): [261210-standards-allowlist-ratchets-in-code-rules](../tickets/open/261210-standards-allowlist-ratchets-in-code-rules.md).
- 2026-11-09: open tickets reviewed against the domain rubric ([261109-standards-ticket-review-rubric](../tickets/closed/261109-standards-ticket-review-rubric.md)): the pkg-doctor demux merged into [261108-standards-repo-doctor-split](../tickets/closed/261108-standards-repo-doctor-split.md); closed: publish-tools, tecmo-disk-burndown, domain-split-watch, hot-pr-branch, keychain-secrets-bin; skills pinning is the open research question ([261107-standards-github-mode-for-vibes-repos](../tickets/closed/261107-standards-github-mode-for-vibes-repos.md)).
- 2026-11-09: test-tiers narrows the slow tier to contract and wiring tests ([261109-test-tiers-slow-needs](../tickets/closed/261109-test-tiers-slow-needs.md)); the reports triage filed [pkg-doctor snags](../tickets/closed/261109-standards-pkg-doctor-report-snags.md), [flow and hooks snags](../tickets/closed/261109-standards-flow-hooks-report-snags.md) and [skill gaps](../tickets/closed/261109-standards-skill-gaps-from-reports.md).
- 2026-11-08: vibes-scheduler plan drafted (project 05, draft, waiting on the owner's read; no code): [261108-standards-vibes-scheduler](../tickets/closed/261108-standards-vibes-scheduler.md).
- 2026-11-08: package policy and tools are moving to `~/projects/vibes-package` (new repo): [261108-standards-package-policy-handover](../tickets/closed/261108-standards-package-policy-handover.md), [261108-standards-domain-doctrine](../tickets/closed/261108-standards-domain-doctrine.md). Nothing moved yet.
- 2026-11-07: stock-vibes adoption surfaced two tickets: [261107-standards-publish-tools](../tickets/closed/261107-standards-publish-tools.md) (owner go-ahead and names) and [261107-standards-code-rules-file-bytes](../tickets/closed/261107-standards-code-rules-file-bytes.md). Parked ADRs, blocking hooks and publish-branches tickets closed (reopen conditions met by stock-vibes).
- 2026-11-07: GitHub mode for vibes-repo and vibes-model: [261107-standards-github-mode-for-vibes-repos](../tickets/closed/261107-standards-github-mode-for-vibes-repos.md); disk-upkeep's first-use revision is its trial PR (branch `docs/disk-upkeep-first-use`).
- 2026-11-07: disk-upkeep skill and tecmo's disk burndown: [261107-standards-tecmo-disk-burndown](../tickets/closed/261107-standards-tecmo-disk-burndown.md).
- Dependency ownership (done 2026-11-07, closed): `toolchain/references/dependencies.md` policy; pkg-doctor `link` writes the source into the declaring member; warnings `dependency-level`, `lock-stale`, `dependency-unused`, `dependency-undeclared` with `pkg-doctor.json` exceptions; bare `fix` applies only shown errors. tecmo has ~100 new warnings to calibrate (open follow-up). See [the ticket](../tickets/closed/261107-standards-dependency-ownership.md).
- vibes.json and explicit no-op (done 2026-11-07, closed; owner kept the class names): new packages/vibes-config (TS) and packages/vibes-config-py (Python, vibes-repo's first uv member), pkg-doctor vibes-config/vibes-home rules, publish reads publish.push; first customers text-geometry, football-scans, tecmo-super-bowl (drafts, config only). See [the ticket](../tickets/closed/261107-standards-environments-and-vibes-config.md).
- Cross-repo policy (done 2026-11-07): `cross-repo` skill (core), mechanics in toolchain `references/sharing.md`, pkg-doctor `link`/`pin`/`links` and the `cross-repo-link` warning; per-repo tickets filed in football-scans, tecmo and data-labelling-skill. Owner questions in [the ticket](../tickets/closed/261107-standards-cross-repo.md) and the board. See [the ticket](../tickets/closed/261107-standards-cross-repo.md).
- `packages/pkg-doctor`: manypkg-style workspace policy for Yarn + uv (check, fix, new); in this
  repo's `yarn check`. It caught the setuptools trap: a uv member with no build backend and no
  `[tool.uv] package = false` breaks `uv sync` once the root depends on it. Skills `package-doctor`
  (with `references/migrations.md`) and `package-create` use it.
- CLI framework (done 2026-11-07): the four CLIs run on gunshi (TS, lazy route table, one module per command) and exit 2 on usage errors; cyclopts for Python; `cli-feature` skill; `pkg-doctor new ts-cli|py-cli`. See [the ticket](../tickets/closed/261106-standards-cli-framework.md).
- Command contract and AGENTS.md policy (done 2026-11-07): `agents-doctor` skill, `toolchain/references/commands.md`, code-rules `agents-md` rule. See [the ticket](../tickets/closed/261107-standards-command-contract.md).
- code-rules entry-files messages (done 2026-11-07): say "holds code beyond imports and exports / `__all__`"; TS `index.ts` accepts `import {a}; export {a}`. See [the ticket](../tickets/closed/261106-standards-code-rules-init-message.md).
- code-rules ported to `packages/code-rules`; football-scans runs it via yarn link. Ticket closed;
  the stock-vibes switch moved to the parked rebase ticket. Python sharing stays parked.
- Skills drafted 2026-11-06 from stock-vibes' `docs/code-organization.md` and `docs/development.md`
  and football-scans' toolchain.

- From the repo survey (owner-filtered 2026-11-06): the small standards tickets (ticket lifecycle, side-quest rule, storage safety, guard tests, fragile gates and ledgers, template additions, README "What's here") are done; tree identity closed as cancelled; release versioning closed (the football-scans first version waits on the owner's word there). Parked with reopen conditions: blocking hooks and PR ceremony, feature branches in publish, ADRs. See the board.

## Proven, not yet integrated

- `packages/code-rules` runs in football-scans; stock-vibes keeps its own copy until
  [261106-adoption-stock-vibes](../tickets/closed/261106-adoption-stock-vibes.md) unparks.

## Backlog

- [261106-standards-code-rules](../tickets/closed/261106-standards-code-rules.md): code-rules as the
  first shared package; gives this repo its toolchain.
- [261106-standards-python-sharing](../tickets/closed/261106-standards-python-sharing.md): how a
  Python package is shared across repos (closed: uv conventions).
- Templates and `yarn new` (stock-vibes `templates/`, `tools/scaffold`) as shared scaffolding,
  after code-rules.
