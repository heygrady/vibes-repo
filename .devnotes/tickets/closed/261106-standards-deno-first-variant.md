---
title: A Deno-first toolchain variant
status: closed
track: standards
created: 2026-11-06
updated: 2026-11-07
---

Survey contradictions (toolchain): tecmo is Deno-only.

Reopen: a webgpu repo is re-activated.

Owner (2026-11-06): "ticket the ones that are in line with our philosophy and are clearly additive and good common sense to adopt and inline with broader community concensus of process that works. Park the idea that are good as optional clamps that make more sense once your strap on a collaboration platfom like github and additional developers requiring a pr ceremony."
Tests (owner): "effective documentation -- capture enough that it's useful"; "avoid tedium and pointless ceremony for no one"; "embrace what helps -- if traceability is easy and helpful then add that in; if it's noisy and wasteful then delete it or skip it."

Owner (2026-11-06): "I liked this but deno is deprecated. It's still the best test runner for webgpu projects."

Owner (2026-11-07): "Probably tecmo could drop deno or invert it so that deno is not the primary task runner and recenter on viteplus, yarn and uv, pretty much in that order. Some repose that need webgpu benefit from deno as a test env becuase it unlocks seamless normal testing of webgpu dependend code and is also recommended for other similar core web apis that are in deno but are not in node. Otherwise, deno has a very minimal usecase that would be, again, isolated to the package that needs it rather then beeing a primary way to work. That was a tecmo experiment and sadly deno became deprecated when cloudflare purchased it so we want to move away from it and do things the vibes-repo way."

## Done when

- [x] Superseded: no Deno-first variant. Deno is a per-package exception (a package that needs WebGPU or another web API Node lacks keeps its `deno.json` and a `"test": "deno test"` script); the standard is Vite+, then Yarn, then uv, with no root `deno.json`.

## Log

- 2026-11-06: filed from the owner's decisions on [the survey](../../projects/01-repo-survey/README.md).
- 2026-11-07: closed, superseded by the per-package Deno exception (toolchain skill, commands.md package contract; agents-doctor template; pkg-doctor `deno-only` warning replaces `deno-workspace` and `deno-exports`). text-geometry and football-scans dropped their root `deno.json`. tecmo's own exit is a separate plan.
