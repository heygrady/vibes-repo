---
title: Tree identity in the commit pass report
status: closed
track: standards
created: 2026-11-06
updated: 2026-11-07
---

Survey idea 1, the easy part only: the commit-everything report names the working-tree id the checks ran on (git-hooks already computes one) so it is clear what was verified. Not the three-agent chain.

Owner (2026-11-06): "ticket the ones that are in line with our philosophy and are clearly additive and good common sense to adopt and inline with broader community concensus of process that works. Park the idea that are good as optional clamps that make more sense once your strap on a collaboration platfom like github and additional developers requiring a pr ceremony."
Tests (owner): "effective documentation -- capture enough that it's useful"; "avoid tedium and pointless ceremony for no one"; "embrace what helps -- if traceability is easy and helpful then add that in; if it's noisy and wasteful then delete it or skip it."

## Done when

- [ ] commit-everything report names the tree id.

## Log

- 2026-11-06: filed from the owner's decisions on [the survey](../../projects/01-repo-survey/README.md).
- 2026-11-07: Closed (cancelled): ceremony no one reads. The hooks already key each check by the tree (`treeKey` in git-hooks, "(same tree as the last check)"), so every commit's hash names the tree that was checked, and the working agent is told not to re-check commit passes. A tree id in the report would add a line nobody acts on.
