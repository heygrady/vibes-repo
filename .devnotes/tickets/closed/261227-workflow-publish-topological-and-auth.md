---
title: Own topological registry publishing, split CI auth, and npmjs provenance in vibes-publish
status: closed
track: workflow
created: 2026-12-27
updated: 2026-12-27
---

**Diagnosis:** Shadow domain — "Registry Distribution & Topology"
([project 11](../../projects/11-publish-alignment/README.md)).

Today `vibes-publish` delegates actual publishing to a root `package.json` one-liner copied across
repos (`"release:destinations": "yarn workspaces foreach -A --no-private npm publish --tolerate-republish"`).
Because no code owns distribution:
- `-t` (`--topological`) is missing, so dependent packages can publish before their newly bumped
  dependencies are live on the registry (critical for 20+ package graphs like `neat-js`).
- `release.yml` assumes one `GITHUB_TOKEN` for both `yarn install` and publish, which breaks repos
  that install cross-org private GitHub Packages (like `hexagonoids` reading `@neat-evolution/*`
  with `NEAT_EVOLUTION_TOKEN` and publishing `@heygrady/*` with `GITHUB_TOKEN`).
- Public packages (`access: "public"`) and npmjs.com OIDC Trusted Publishing (`--provenance` +
  `id-token: write`, zero long-lived tokens) have no first-class support or documentation.

Owner (2026-12-27): "release:destinations lacks topological ordering (-t): Good catch",
"Single-token assumption in release.yml breaks cross-org GitHub Packages: Good catch",
"Registry & npmjs.com readiness: Great. Let's get our practices up to date."

## Done when

- [ ] `@heygrady/publish` publishes Node workspaces in topological order (`-t` / dependency-graph
  order) with `--tolerate-republish`, rather than relying on a fragile hand-copied root script
  (keep `release:destinations` as an optional override/hook for custom destinations if declared).
- [ ] Support both `access: "restricted"` and `access: "public"` packages cleanly, and support
  npmjs.com publishing with OIDC Trusted Publishing (`--provenance`, `id-token: write`) alongside
  GitHub Packages (`vibes.json` `publish.destinations` + `package.json` `publishConfig`).
- [ ] Document and support split install-vs-publish tokens in the `release.yml` template and
  `repo-doctor`'s `ci-workflow` rules (read token for `yarn install` when consuming cross-org
  GitHub Packages; `GITHUB_TOKEN` scoped to the publish step).
- [ ] Update `vibes-repo`'s own `package.json` / `release.yml` and the `publish` and `toolchain`
  skills to reflect the new contract.
- [ ] Unit tests cover topological publish order, provenance flag gating, and split-token workflow
  validation in `repo-doctor`.

## Log

- 2026-12-27: Filed from [project 11](../../projects/11-publish-alignment/README.md).
- 2026-12-27: Implemented native topological publishing (`publish-registry.ts`, default
  `yarn workspaces foreach -Apt --no-private npm publish --tolerate-republish` with optional
  `--provenance` via `publish.provenance: true`, `release:destinations` now optional hook), added
  `npm` destination and `provenance` to `vibes-config`, added `provenance-token` (`id-token: write`)
  check in `repo-doctor`, fixed `vibes-repo/package.json` `-Apt`, and documented split install vs.
  publish auth in `packages/publish/docs/standalone.md`. Closed (completed).
