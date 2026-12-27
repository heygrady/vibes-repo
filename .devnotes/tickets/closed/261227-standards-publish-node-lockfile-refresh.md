---
title: Add yarn.lock refresh to vibes-publish node ecosystem adapter
status: closed
track: standards
created: 2026-12-27
updated: 2026-12-27
---

**Diagnosis:** Ecosystem adapter parity gap ([project 11](../../projects/11-publish-alignment/README.md)).

`packages/publish/src/ecosystems/uv.ts` defines a `lockfile` hook (`uv.lock` refreshed via
`uv lock --offline` / `uv lock`) that `applyVersions` runs and commits alongside manifest bumps.
`packages/publish/src/ecosystems/node.ts` defines no `lockfile` hook at all, so `yarn.lock` is
never refreshed when `vibes-publish version` bumps workspace versions. `hexagonoids` explicitly runs
`changeset version && yarn install` (with `YARN_ENABLE_IMMUTABLE_INSTALLS=false`) to keep
`yarn.lock` consistent.

Owner (2026-12-27): "Missing yarn.lock refresh on version bumps: Fix."

## Done when

- [ ] `packages/publish/src/ecosystems/node.ts` implements `lockfile` for `yarn.lock` (running
  `yarn install --mode=update-lockfile` with `YARN_ENABLE_IMMUTABLE_INSTALLS=false`, or equivalent
  fast/offline-safe refresh) with a clear retry message if it fails.
- [ ] `applyVersions` commits `yarn.lock` when it changes during a node version bump (and leaves it
  alone if unchanged or absent).
- [ ] `refuseUnsafe` checks `yarn.lock` for uncommitted changes before mutating it (already wired
  through `lockfileOf`).
- [ ] Unit tests cover `yarn.lock` refresh, clean no-op when unchanged, and failure fallback message.
- [ ] `packages/publish/docs/` updated to document `yarn.lock` handling alongside `uv.lock`.

## Log

- 2026-12-27: Filed from [project 11](../../projects/11-publish-alignment/README.md).
- 2026-12-27: Verified against `yarn.lock` in `vibes-repo` and `hexagonoids`: Yarn 4 records
  `version: 0.0.0-use.local` for `workspace:` entries and does not record workspace `package.json`
  versions (`packages/publish/docs/version.md` already stated this accurately). `hexagonoids` only
  ran `yarn install` after `changeset version` because Changesets' template assumed non-`workspace:`
  semver ranges. Running `yarn install` per bumped package would be slow and a no-op. Closed
  (cancelled): not needed under Yarn 4 `workspace:` ranges.
