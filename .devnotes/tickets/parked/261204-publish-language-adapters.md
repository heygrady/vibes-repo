---
title: "publish and repo-doctor links: one adapter per language (node, uv, then Cargo)"
status: parked
track: workflow
created: 2026-12-04
updated: 2026-12-04
---

Reopen: a Rust repo exists (the Cargo spike), or a repo-doctor links change would touch both languages (the adapter reshuffle).

Follows [261204-publish-history-only-versioning](../closed/261204-publish-history-only-versioning.md) (do
that first: it deletes one of the language branches, `keptPath`). Parent:
[261204-workflow-git-practices](../closed/261204-workflow-git-practices.md).

Owner, 2026-12-04: formalize the uv side of versioning and linking, "and leave open the
possibility of integrating other workspaces. For instance, Rust workspaces would integrate
seamlessly with this yarn/uv rigging."

## Why

Both tools work for node and uv and are in use (stock-vibes has 87 `<folder>@<version>` tags;
`rig-core` is pinned cross-repo by git tag), but each language is a `kind: "node" | "python"`
branch spread across files: in publish `packages.ts`, `history.ts`, `dependents.ts`,
`changesets.ts` and `version.ts` (`uvLock`); in repo-doctor `src/links/` (`ts.ts`, `py.ts`,
`py-set.ts`, ...). A third language today means editing all of them.

## Owner decision, 2026-12-04

Shrinks. History-only versioning left the per-language code in three files (`packages.ts`,
`dependents.ts`, the `uvLock` step in `version.ts`): do the node/uv adapter cleanup only, and park
the Cargo spike until a Rust repo exists (plan item 4, and its done-when box, wait for that).

## Plan

1. **publish: an ecosystem adapter.** Each supplies: find its workspaces (manifest, name,
   version), read and write the version, the workspace dependencies that cascade (published
   fields for node, `[project]` runtime requirements for uv), refresh the lockfile, extra
   version files (node's `deno.json`). Node and uv become the first two adapters, a refactor
   with no behavior change (the existing tests hold). The shared core keeps the policy, history,
   cascade, CHANGELOG, tags and CI.
2. **repo-doctor links: a link/pin adapter.** Each supplies how a link is written (Yarn
   `portal:` resolution; uv editable `path` source), how a pin is written (npm range and
   `.yarnrc.yml`; uv git source with tag and subdirectory, or index), and how a set is found.
   Sets, hops, drift, `pinMany` agreement and the guard stay shared.
3. **Small fixes found on the way:** a uv member with `dynamic = ["version"]` warns instead of
   being skipped silently; the `pyproject.toml` version line accepts single quotes (or reads
   TOML properly); decide whether a `__version__` in the source is kept in step or forbidden by
   pkg-doctor.
4. **Cargo as the design check (a spike, not a commitment):** `[package] version` (or
   `version.workspace`), `path` dependencies for the cascade, `cargo update -w` for the lock;
   link as `[patch]`, pin as a git source with a tag. If the adapter interface needs a
   Cargo-shaped hole, change it before it settles.

Not in scope: prerelease versions, publishing Python to an index (repo-doctor's index backend
stays config-only).

## Done when

- [x] publish has an adapter interface; node and uv are adapters; no `kind ===` branch is left
      in the shared core; existing tests pass unchanged.
- [ ] Parked: repo-doctor links left as they are (node and uv are already separate files); an adapter there is a reshuffle without removing duplication. repo-doctor links the same, with its existing tests passing.
- [ ] Parked (later): the dynamic-version and quoting fixes land, with tests.
- [ ] Parked: Cargo waits for a Rust repo, until one exists: a Cargo spike (a test fixture or a short note) shows the
      interface fits, or records what changed to make it fit.

## Log

- 2026-12-04: filed from a review of publish and repo-doctor links.
- 2026-12-04: the why is [ADR 0003](../../../docs/decisions/0003-versions-from-git-history.md)
  (languages are adapters, not a changesets fork).
- 2026-12-04: trimmed (owner): node/uv cleanup in the three files only; Cargo parked until a Rust repo exists. Last in the new order.
- 2026-12-04: publish half done, no behavior change (parity test and goldens untouched, 138 publish tests, `yarn check` and `yarn test` green). `packages/publish/src/ecosystems/`: `types.ts` (the `Ecosystem` interface: `find`, `versionIn`, `versionLine`, `write`, `extraFiles`, `dependencies`, optional `lockfile`), `node.ts` (incl. `deno.json`), `uv.ts` (incl. `uv lock`), `registry.ts` (`ECOSYSTEMS`, `ecosystemOf`). `packages.ts`, `dependents.ts`, `history.ts` and `version.ts` no longer branch on `kind`; a new language is one file plus a line in `registry.ts`. `Versioned.kind` is now a plain string. repo-doctor links left: `src/links/` has no `kind ===` branching, node and uv are already separate files (`ts*.ts`, `py*.ts`) joined in `find.ts`/`ops.ts`, so an adapter there is a larger reshuffle, not a removal of duplication; the second box stays open. Cargo is parked until a Rust repo exists (fourth box stays open).
- 2026-12-04: only parked or later boxes are left: Cargo waits for a Rust repo; repo-doctor links stay as they are (separate files already); the dynamic-version and quoting fixes are later. Ticket stays open as a follow-up; the git-practices parent is closed.
- 2026-12-04: parked (triage 2): every box left is parked on a condition, no work is waiting. Reopen: a Rust repo exists (the Cargo spike), or a repo-doctor links change would touch both languages (the adapter reshuffle).
