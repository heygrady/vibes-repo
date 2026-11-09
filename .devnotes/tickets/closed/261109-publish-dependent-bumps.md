---
title: "vibes-publish: dependents of a bumped package get no version, so their published pins lag"
status: closed
track: tooling
created: 2026-11-09
updated: 2026-11-09
---

**Diagnosis (coordinator, 2026-11-09): missing policy.** Yarn publishes a `workspace:*`
dependency as the exact version on disk. The version step bumped only packages with their own
commits, so `@heygrady/pkg-doctor@0.14.1` still depends on `@heygrady/repo-doctor: 0.5.0` and
customers' `pkg-doctor check` runs 0.5.0's rules after 0.6.0 shipped (PR #36). flow 0.8.3 and
publish 0.5.1 pin repo-doctor 0.5.0 / vibes-config 0.1.0 too; git-hooks 0.6.0 pins publish 0.5.0.
The fix is changesets' `updateInternalDependencies: patch` convention in publish's planning.

## Done when

- [x] When a package bumps, every non-private package depending on it through `workspace:` in
  dependencies, optionalDependencies or peerDependencies gets at least a patch, transitively; a
  higher own bump is kept; devDependencies do not cascade. Pure tests, graph in and bumps out
  (`tests/dependents.test.ts`).
- [x] Its CHANGELOG says which dependency moved (`Dependency bumps: repo-doctor 0.6.0`);
  `status` and `version --dry-run` show the cascaded bumps and why; tags are planned first,
  dependents included, and versioned dependencies first. One wiring test
  (`tests/version.test.ts`).
- [x] uv members: decided. A member naming another in its runtime requirements cascades the
  same way, since a consumer pins such a set at the dependent's tag (repo-doctor `pinSet`).
- [x] Docs: publish `docs/policy.md`, `docs/version.md`; toolchain `references/hooks-and-versions.md`
  (Versions, the rule's home); publish skill one pointer line.
- [x] The open gap: `.changeset/pkg-doctor-deps.md` (patch) for pkg-doctor, the one lagging
  package the cascade does not reach in this release; `status` lists publish, flow, git-hooks
  and pkg-doctor once the fix is committed.

## Log

- 2026-11-09: filed and fixed on feat/publish-dependent-bumps. `src/dependents.ts`:
  `cascadeBumps` (pure), `dependencyOrder`, `dependencyGraph` (manifests); `planVersions` uses
  them. Python cascades, matching how `pinSet` treats a host set.
- 2026-11-09: Closed (completed).
