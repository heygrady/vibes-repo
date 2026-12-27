---
title: Own published artifact verification (packed tarball exports, deps, types, bins)
status: closed
track: standards
created: 2026-12-27
updated: 2026-12-27
---

**Diagnosis:** Shadow domain — "Published Artifact Verification"
([project 11](../../projects/11-publish-alignment/README.md)).

Workspace tests import TypeScript `src/*.ts`, while consumers install packed tarballs via
`publishConfig.exports` and `publishConfig.bin` (`dist/*.js`). Because no tool in `vibes-repo` owns
verifying the packed artifact as a consumer receives it, `vibes-repo` shipped a broken
`repo-doctor@0.11.0` CLI bin (`docs/field-notes.md`, 2026-11-09). Meanwhile, `neat-js` solved this
cleanly with an ad-hoc 162-line `scripts/check-package-exports.mjs` that packs every public
workspace, unpacks into an isolated temp store containing only declared dependencies, imports every
export in Node, and runs `tsc --noEmit` under both `bundler` and `nodenext`.

Owner (2026-12-27): "No packed-artifact verification before publish (a real bug vibes-repo already
hit): Fix it."

## Done when

- [x] Decide the honest home (`vibes-publish verify` or `pkg-doctor exports` called by
  `vibes-publish` before publishing) and document the contract in that package's `docs/`.
- [x] Manifest parity check: for every publishable TS package, verify `exports` mirrors
  `publishConfig.exports` and `bin` mirrors `publishConfig.bin` (preventing source/dist drift).
- [x] Isolated tarball verification (ported from `neat-js/scripts/check-package-exports.mjs`):
  - Pack every non-private workspace (`yarn workspaces foreach -A --no-private pack`).
  - Unpack into a temp store where each package sees only its declared `dependencies` /
    `peerDependencies` (catches undeclared/phantom imports).
  - Verify runtime `import` of every exported subpath in Node.
  - Verify TypeScript types (`tsc --noEmit --strict`) under both `bundler` and `nodenext`.
  - Verify every declared `publishConfig.bin` executes cleanly (`--help` smoke check, non-empty
    output, exit 0) — directly preventing the `repo-doctor@0.11.0` empty-chunk bug.
- [x] Wire into `vibes-publish` pre-publish path (and runnable standalone in PR CI, e.g.
  `yarn vibes-publish verify`), with clean temp-folder teardown in `finally` (`test-temp-folders`
  skill).
- [x] Verified on `vibes-repo`'s own packages (and ready to replace `neat-js`'s custom script).

## Log

- 2026-12-27: Filed from [project 11](../../projects/11-publish-alignment/README.md).
- 2026-12-27: Implemented `vibes-publish verify` (`verify-manifest.ts`, `verify.ts`,
  `commands/verify.ts`, `docs/verify.md`, `tests/verify-manifest.test.ts`), wired into `ci.ts`
  after `yarn build` (with `--skip-verify` escape hatch). Dogfooding on `vibes-repo` caught
  string-vs-object `bin` normalization (`repo-doctor`) and host-runtime-only exports
  (`@heygrady/test-live-data-vitest/setup`, now declared via `vibes.verify.skipRuntime` while still
  typechecked). Verified green: 8 packages, 9 exports, 6 bins; 19/19 publish test files (145 tests)
  and `check:ts`, `check:rules`, `check:packages` all pass with 0 errors. Closed (completed).
