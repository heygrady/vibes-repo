---
title: Formalize app deployment contract on release (git-integrated vs ci-deployed hosts)
status: closed
track: workflow
created: 2026-12-27
updated: 2026-12-27
---

**Diagnosis:** Missing domain contract ([project 11](../../projects/11-publish-alignment/README.md)).

`vibes.json` already declares `apps` (`vercel`, `cloudflare`, `firebase`, `github-pages`, `none`),
but `webHostStage` in `packages/publish/src/release.ts` is only a passive log line and
`vibes-publish ci` does not coordinate app deployments. Repos deploy apps in two distinct ways:
- **git-integrated** (`vercel` for `hexagonoids`, `github-pages`): host deploys automatically on
  push to `main` (and skips `[skip ci]` release commits, preventing double deploys).
- **ci-deployed** (`firebase` for the blog, `cloudflare` Workers, future `tecmo` editions): CI runs
  the app's deploy command after `publish` and `push tags` succeed.

Owner (2026-12-27): "Also, app publishing on release is part of what hexagonoids does, and what the
blog does and what we will want tecmo editions to do eventually. Ok, let's fix this up too."

## Done when

- [ ] Extend `vibes.json` `apps.<dir>` schema (`@heygrady/vibes-config`) with optional
  `deployMode?: "git-integrated" | "ci-deployed"` and `deployScript?: string`.
- [ ] Add `packages/publish/src/deploy.ts` with pure `planAppDeploys(config, scripts)` (defaulting
  `vercel` / `github-pages` to `git-integrated` and `firebase` / `cloudflare` to `ci-deployed` when
  `deployMode` is omitted) and `runAppDeploys(...)`.
- [ ] Wire `runAppDeploys` into `vibes-publish ci` after tags are pushed (only when something was
  released or on `workflow_dispatch`), reporting `run` or `no-op: <reason>` per app explicitly.
- [ ] Document the contract in `packages/publish/docs/apps.md`.
- [ ] Pure unit tests cover `planAppDeploys` across `vercel`, `firebase`, `cloudflare`, `none`,
  explicit `deployMode` overrides, and custom `deployScript`.

## Log

- 2026-12-27: Filed from [project 11](../../projects/11-publish-alignment/README.md) app-publishing
  review.
- 2026-12-27: Added `deployMode` (`git-integrated` | `ci-deployed`) and `deployScript` to `vibes-config`, implemented `deploy.ts` (`defaultDeployMode`, `planAppDeploys`, `runAppDeploys`), wired into `ci.ts`, added `tests/deploy.test.ts` and `packages/publish/docs/apps.md`. Closed (completed).
