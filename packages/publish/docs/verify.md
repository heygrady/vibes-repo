# Packed artifact verification (`vibes-publish verify`, `src/verify.ts`, `src/verify-manifest.ts`)

Workspace tests import TypeScript `src/*.ts`, while consumers install packed tarballs via
`publishConfig.exports` and `publishConfig.bin` (`dist/*.js`). `vibes-publish verify` tests every
publishable Node workspace as a consumer receives it, catching drift, undeclared dependencies,
broken type exports, and empty CLI bin chunks (such as the `repo-doctor@0.11.0` incident in
`docs/field-notes.md`, 2026-11-09).

Build first (`yarn build`), then run `yarn vibes-publish verify`.

## What it checks

1. **Manifest parity (`verify-manifest.ts`):** When a package declares both `exports` and
   `publishConfig.exports` (or `bin` and `publishConfig.bin`), the workspace fields must mirror the
   published ones (`./dist/*.js` ↔ `./src/*.ts`, stripping `types`).
2. **Pack & isolated dependency store (`verify.ts`):** Packs every non-private Node workspace
   (`yarn workspaces foreach -A --no-private pack`) into a temporary directory (always removed in
   `finally`), unpacks each tarball, and links **only** its declared `dependencies` (plus optional
   and peer dependencies when installed in the repo root). Any undeclared/phantom import fails.
3. **Runtime import:** Writes an ESM entry importing every exported subpath (skipping wildcards,
   non-JS assets such as `.json`, and any subpath listed in `package.json`
   `vibes.verify.skipRuntime` for host-runtime-only entries like Vitest setup files or browser
   entries) and runs it in Node.
4. **TypeScript resolution:** When `typescript` is installed in the repo root (and `--skip-types`
   is not passed), runs `tsc --noEmit --strict` against all exports (including `skipRuntime`
   subpaths) under both `bundler` and `nodenext` module resolution.
5. **CLI bin smoke check:** Unless `--skip-bins` is passed, runs every declared `bin` from its
   unpacked tarball with `--help`, failing on non-zero exit or empty stdout.

## Tests

`tests/verify-manifest.test.ts` covers the pure manifest parity, path mapping, specifier
extraction, and bin normalization logic with zero filesystem or subprocess I/O.
