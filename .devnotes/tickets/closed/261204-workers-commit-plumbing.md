---
title: "workers: the launcher reports what changed in every repo; a relay commits only the worker's paths"
status: closed
track: workflow
created: 2026-12-04
updated: 2026-12-04
---

Plan items 9 and 10 of [08-git-practices](../../projects/08-git-practices/README.md)
([the plan](../../projects/08-git-practices/reports/261204-git-plan.md)). Parent:
[261204-workflow-git-practices](../closed/261204-workflow-git-practices.md). Fourth in the burndown; it may
run alongside the others because most of it is in vibes-model. Item 10 follows item 9.

Work spans two repos: `rig_core.worker` is in vibes-model (rig-core); `vibes-flow` and the
`agent-workers` skill are in vibes-repo. The ticket lives here (cross-repo skill: file here,
hand the vibes-model half to its session).

Owner, 2026-12-04: item 10 yes, after item 9.

## Why

The relay is a low-tier model running `shasum` and `diff` recipes in bash and parsing a free-text
`commit: requested` line. It only snapshots the driver's repo, so edits a worker makes in a
connected repo (vibes-model, vibes-package) are invisible to `changed:` and to the commit pass. A
relay's whole-tree `commit-everything` also sweeps up the driver's half-written files and pushes
them (why the owner moved to commit-on-request, 2026-12-04).

## Plan

1. **Item 9, vibes-model.** `rig_core.worker` snapshots `git status` and file hashes before and
   after each turn across the primary repo and every declared connected repo (`writable_roots`,
   `write_file` mounts), and writes `changed_by_repo: { "<repo>": ["path", ...] }` and
   `commit_requested: bool` into `result-<n>.json`; `commit_requested` is parsed by the launcher
   from the worker's footer, not by the relay. Files: `rig_core/worker.py`, `worker_turns.py`.
2. **Item 9, vibes-repo.** The relay templates shrink from about 100 lines of shell to a thin
   wrapper that calls the launcher and reads `result-<n>.json`: `relay-agent.claude.md`,
   `relay-agent.codex.toml`, `references/other-drivers.md`. Claude, Codex and agy relays then
   behave the same.
3. **Item 10.** `vibes-flow commit --plan --paths-from <file>`: plan and commit only the paths
   listed (per repo, from `changed_by_repo`), so a relay commits what its worker touched and the
   driver's whole-tree `commit-everything` stays the driver's finish. Files:
   `flow/src/features/commit/plan.ts`, `flow/src/commands/commit.ts`,
   `skills/agent-workers/SKILL.md`, the relay template.

## Done when

- [x] A `hydrogen` or `terra` turn that edits files in vibes-model and vibes-repo reports exact
      per-repo `changed_by_repo` in `result-<n>.json`, with no bash diffing in the relay prompt.
- [x] `commit_requested` is a field in `result-<n>.json`, parsed by the launcher.
- [x] The relay templates are thin wrappers (line count and shell recipes gone).
- [x] A worker turn with `commit_requested` commits only its own paths in each touched repo,
      leaving unrelated dirty files alone (test in `packages/flow/tests/`).
- [x] rig-core released (after 0.18.0); the pin and the new relay template go to the consumers
      that run workers (stock-vibes, tecmo-super-bowl) in a later consumer pass, not here
      (vibes-repo does not depend on rig-core).

## Log

- 2026-12-04: filed from plan items 9 and 10; owner decided item 10 yes, after item 9.
- 2026-12-04: built in both repos, uncommitted pending the commit pass at that time. vibes-model
  (feat/worker-changed-paths): `rig_core.worker_changes`; `result-<n>.json` gains
  `changed_by_repo` (the run's repo plus each declared-writable git root of the turn's vendor file;
  paths dirty after the turn whose content changed) and `commit_requested` (a `commit: requested`
  line in the response's last five non-empty lines); a failed turn carries `changed_by_repo` too.
  vibes-repo (feat/scoped-commits): `vibes-flow commit --plan --paths/--paths-from` (any agent in
  a busy tree, not only relays; lock, branch check and push backstop unchanged), documented in
  commit-everything; relay template thin (no shell diffing; commits only on `commit_requested`,
  scoped per touched repo). Path hold (`hold --paths`) not built: same filter, but it needs its own
  log line, clearing and status row. Deployed relays in `.claude/agents/` stay until the pin moves.
- 2026-12-04: landed: rig-core 0.19, `vibes-flow commit --paths/--paths-from`, thin relays, pinned in stock-vibes. Open: one live probe of a worker turn (hydrogen or terra editing in two repos) for the first done-when box; it is first in the new order.
- 2026-12-04: live probe passed in stock-vibes. A terra turn through the thin relay (rig-core 0.19) edited one log line with an unrelated untracked draft in the tree; `changed_by_repo` named only that file, `commit_requested` was true, and the relay made one scoped commit (stock-vibes 6365795, one file) and left the draft alone. The connected-repo case is covered by rig-core's tests (stock-vibes' worker files declare no writable repo). Closed, completed.
