---
title: pkg-doctor new py-model-package
status: closed
track: standards
created: 2026-11-08
updated: 2026-11-09
---

Owner, 2026-11-08, on when to build it: "now. We already have a couple of packages and they are already off spec and we need to make several more. This is foundational and also an opportunity to build this out while we migrate all of our individual models."

Built in pkg-doctor (`src/templates/py-model-package.ts`) to the spec in vibes-package `docs/templates.md`; it moves with pkg-doctor ([261108-migration-pkg-doctor](../../../../vibes-package/.devnotes/tickets/open/261108-migration-pkg-doctor.md)).

## Done when

- [x] `pkg-doctor new py-model-package packages/foo-model -d "..."` in a scratch `new-repo`: `yarn check` and `yarn test` green (13 generated tests), pkg-doctor 0 errors (one `cross-repo-link` warning, the rig-core link).
- [x] Template tests in `tests/py-model-package.test.ts`; docs in `docs/create.md` and `docs/run.md`; `package-create` names the kind.
- [x] The storage backend contract filed for rig-core: vibes-model `261108-rig-core-asset-backends`.

## Log

- 2026-11-08: built. The generated `registry` feature holds `AssetBackend`, `Retention`, `plan_prune`; the archive tier is the record (the weights guard).
- 2026-11-08: found, not mine: `pkg-doctor new-repo --keep ts|py` leaves AGENTS.md lines naming `yarn check:workspaces`, `yarn dev:py` and `yarn dev`, so `yarn check` fails on a fresh repo (agents-md rule). Filed here for the next new-repo pass.
- 2026-11-09: all done-when boxes ticked. Closed; board row removed.
