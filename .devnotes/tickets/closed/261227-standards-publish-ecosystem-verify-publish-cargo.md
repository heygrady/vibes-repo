---
title: Multi-language Ecosystem verify/publish parity (Node, Python uv, and Rust Cargo adapter)
status: closed
track: standards
created: 2026-12-27
updated: 2026-12-27
---

**Diagnosis:** Language parity gap ([project 11](../../projects/11-publish-alignment/README.md);
extends parked [261204-publish-language-adapters](../parked/261204-publish-language-adapters.md)).

`packages/publish/src/ecosystems/` already abstracts versioning across `node` and `uv`, but
`verify` and registry `publish` are still Node-only, and Rust (`Cargo.toml`) has no ecosystem
adapter yet even though Rust workspaces are starting to appear (e.g., `hexagonoids`'s
`hexagonoids-wasm` / `hexagonoids-napi`).

Owner (2026-12-27): "We need to support ts packages and py packages the same way. The same
automated steps apply and just some of the mechanical steps of using uv instead of yarn are
different. And some day we will want to onboard other languages. Already rust is starting to show
up in a few projects... Let's go ahead and add a full opinion on how to merge cargo into our
accepted package type and shared workspace."

## Done when

- [ ] Extend `Ecosystem` (`packages/publish/src/ecosystems/types.ts`) with optional `verify` and
  `publish` hooks so `vibes-publish verify` and `vibes-publish ci` / `release` dispatch cleanly by
  ecosystem without hardcoding Node.
- [ ] `uv.ts` implements `verify` (`uv build` + isolated temp venv install + import smoke check +
  console-script `--help` check when `uv` is available) and `publish` (git-tag release by default;
  `uv publish` when `py-index` destination is configured).
- [ ] Add `packages/publish/src/ecosystems/cargo.ts` and register it in `ECOSYSTEMS`:
  - `find`: reads `Cargo.toml` `[package]` (`name`, `version` — skipping `version.workspace = true`
    or warning clearly when workspace-inherited).
  - `write`: updates `[package]` `version = "..."` in place without disturbing other tables.
  - `dependencies`: detects intra-workspace `path = "..."` dependencies (runtime `[dependencies]`)
    for transitive patch cascading.
  - `lockfile`: refreshes `Cargo.lock` via `cargo update --workspace` (offline first, then online).
  - `verify`: runs `cargo check` / `cargo package --allow-dirty --no-verify` when `cargo` is
    available.
- [ ] Write `packages/publish/docs/ecosystems.md` documenting the full opinionated contract for
  Node (Yarn 4), Python (`uv`), and Rust (`Cargo`) workspaces in a polyglot monorepo (layout,
  versioning, cross-language boundaries like WASM/N-API, verification, and release).
- [ ] Pure unit tests cover `cargo.ts` (`find`, `versionIn`, `write`, `dependencies`) and
  `uv.ts` verify helpers.

## Log

- 2026-12-27: Filed from [project 11](../../projects/11-publish-alignment/README.md) multi-language
  review.
- 2026-12-27: Added `Ecosystem.verify` (`types.ts`, `verify.ts`), implemented `uv build` verification in `uv.ts`, implemented full Cargo adapter in `cargo.ts` (registered in `registry.ts`, `tests/cargo.test.ts`), and wrote `packages/publish/docs/ecosystems.md` with the full Node/uv/Cargo monorepo contract. Closed (completed).
