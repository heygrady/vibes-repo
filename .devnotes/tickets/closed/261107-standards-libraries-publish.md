---
title: Every workspace outside apps/ publishes; pkg-doctor checks it
status: closed
track: standards
created: 2026-11-07
updated: 2026-12-04
---

**Diagnosis:** missing policy, done: the publish contract (`skills/publish/references/contract.md`) makes every workspace outside `apps/` a published library, and the pkg-doctor `publish` rule warns on a mismatch, which is the broad and stable form of the fix. Owner (2026-11-07): "I would prefer all packages are public in that regard. Public meaning, uploaded to the registry. But the registry itself remain private and managed."

What is left here is only the template: customers learn from the warning and fix their own workspaces (cross-repo skill, our reach), so no per-customer tickets from us.

## Done when

- [x] pkg-doctor warns on a non-app TS workspace with `"private": true` or no `publishConfig` / `build`, and on an app without `"private": true`; `pkg-doctor new` makes libraries that way.
- [x] The text-geometry template follows the contract; then close. (Overtaken: text-geometry is now `vibes-repo-example`, a `kind: template` repo with `publish.strategy: tags`; the `publish` rule only checks `registry` strategy repos, so the template is quiet by design, and its libraries are `private` on purpose.)

## Log

- 2026-11-07: filed with the contract.
- 2026-11-07: pkg-doctor `publish` rule (warnings, `publish.strategy: registry` only; apps/packages/tools, so `templates/` is never seen; Python skipped) and `new ts` / `new ts-cli` now make published libraries (publishConfig, files, build, vite.config.ts). Not released yet. Second box still open: text-geometry template and the other customers (file a ticket each once the release is out).
- 2026-11-09: reworked per the rubric review: cut to the template; the customer half is theirs, told by the warning.
- 2026-12-04: closed (completed). Triage 2: the rule and `new` make published libraries; the template the box named became vibes-repo-example on the `tags` strategy, where the rule does not apply. Customers learn from the warning.
- 2026-12-04: Closed (completed).
