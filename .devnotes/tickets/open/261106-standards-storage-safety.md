---
title: Storage safety rules in toolchain and principles
status: open
track: standards
created: 2026-11-06
updated: 2026-11-06
---

Survey idea 5: resolve symlink targets before write, move or delete; an unmounted archive is a blocker, never a reason to write to the local disk; verify a copy before deleting its source.

Owner (2026-11-06): "ticket the ones that are in line with our philosophy and are clearly additive and good common sense to adopt and inline with broader community concensus of process that works. Park the idea that are good as optional clamps that make more sense once your strap on a collaboration platfom like github and additional developers requiring a pr ceremony."
Tests (owner): "effective documentation -- capture enough that it's useful"; "avoid tedium and pointless ceremony for no one"; "embrace what helps -- if traceability is easy and helpful then add that in; if it's noisy and wasteful then delete it or skip it."

## Done when

- [ ] toolchain (Local storage) states the three rules.
- [ ] docs/principles.md carries them under the "destroy what cannot be rebuilt" stop.

## Log

- 2026-11-06: filed from the owner's decisions on [the survey](../../projects/01-repo-survey/README.md).
