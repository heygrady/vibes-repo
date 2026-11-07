---
title: Feature branches and pushing from publish skills
status: closed
track: standards
created: 2026-11-06
updated: 2026-11-07
---

Survey idea 15 and branching contradiction. Related: [261106-standards-release-versioning](../closed/261106-standards-release-versioning.md).

Reopen: the first publish in a repo that pushes to a shared remote or a registry (GitHub mode: stock-vibes, or neat-js/hexagonoids/blog when re-activated). Was: the first real publish (done 2026-11-06 in text-geometry, kept parked).

Owner (2026-11-06): "ticket the ones that are in line with our philosophy and are clearly additive and good common sense to adopt and inline with broader community concensus of process that works. Park the idea that are good as optional clamps that make more sense once your strap on a collaboration platfom like github and additional developers requiring a pr ceremony."
Tests (owner): "effective documentation -- capture enough that it's useful"; "avoid tedium and pointless ceremony for no one"; "embrace what helps -- if traceability is easy and helpful then add that in; if it's noisy and wasteful then delete it or skip it."

Owner (2026-11-06): "I like this but it's clunky and somewhat ill-suted to a local workflow, but stil valid for package versioning ceremony, even locally."

## Done when

- [x] Reopened when: the first publish in a repo that pushes to a shared remote or a registry.

## Log

- 2026-11-06: filed from the owner's decisions on [the survey](../../projects/01-repo-survey/README.md).
- 2026-11-06: the first publish (text-geometry practice publish, local, no remote) ran on the hot branch with no branch at all: `vibes-publish status`, then `version` (four `chore(version)` commits, one annotated tag each, about a second), `release` a no-op ("every version is tagged"). The version step's own guards (refuse dirty manifests, commit `--only` its paths, refuse existing tags) did what a version branch would. Nothing here needed a feature branch or a push from the skill; what the publish did surface were two tool bugs (UTC CHANGELOG date, `deno.json` version not written), both fixed in `packages/publish`. Decided: keep parked. A branch earns its keep only where someone reviews before merge or a push publishes (a "version packages" PR, a registry), which is GitHub mode, already documented in `packages/publish/docs/release.md`. New reopen condition above.
- 2026-11-07: reopen condition met: stock-vibes pushes to a shared remote and registry. GitHub mode publish is documented (`skills/work-loop/references/github-mode.md`, `packages/publish/docs/release.md`) and stock-vibes has `release.yml` around vibes-publish (unproven until its branch merges; [261107-standards-publish-tools](../open/261107-standards-publish-tools.md) blocks that).
- 2026-11-07: Closed (completed).
