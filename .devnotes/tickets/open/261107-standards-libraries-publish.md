---
title: Every workspace outside apps/ publishes; pkg-doctor checks it
status: open
track: standards
created: 2026-11-07
updated: 2026-11-07
---

The publish contract (`skills/publish/references/contract.md`) makes every workspace outside
`apps/` a published library (no `"private": true`, a `publishConfig`, built to `dist`) and only
apps private. Owner (2026-11-07): "I would prefer all packages are public in that regard.
Public meaning, uploaded to the registry. But the registry itself remain private and managed."
stock-vibes' four TS tools were converted by hand on its adoption branch.

## Done when

- [x] pkg-doctor warns on a non-app TS workspace with `"private": true` or no `publishConfig` /
      `build`, and on an app without `"private": true`; `pkg-doctor new` makes libraries that way.
- [ ] The text-geometry template and the other customers follow (or a ticket each).

## Log

- 2026-11-07: filed with the contract.
- 2026-11-07: pkg-doctor `publish` rule (warnings, `publish.strategy: registry` only; apps/packages/tools, so `templates/` is never seen; Python skipped) and `new ts` / `new ts-cli` now make published libraries (publishConfig, files, build, vite.config.ts). Not released yet. Second box still open: text-geometry template and the other customers (file a ticket each once the release is out).
