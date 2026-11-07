---
title: Package README "What's here" section
status: closed
track: standards
created: 2026-11-06
updated: 2026-11-07
---

Survey idea 9: a short capability preview so agents check before reimplementing. In the README, no per-package agent stub files.

Owner (2026-11-06): "ticket the ones that are in line with our philosophy and are clearly additive and good common sense to adopt and inline with broader community concensus of process that works. Park the idea that are good as optional clamps that make more sense once your strap on a collaboration platfom like github and additional developers requiring a pr ceremony."
Tests (owner): "effective documentation -- capture enough that it's useful"; "avoid tedium and pointless ceremony for no one"; "embrace what helps -- if traceability is easy and helpful then add that in; if it's noisy and wasteful then delete it or skip it."

## Done when

- [x] package-create sets the section.
- [x] test-doctor checks it exists and is current.

## Log

- 2026-11-06: filed from the owner's decisions on [the survey](../../projects/01-repo-survey/README.md).
- 2026-11-07: Closed (completed). `pkg-doctor new` READMEs get a "What's here" section (one line per export or command; `readme()` in `templates/context.ts`, 1 test); package-create step 5 says to keep it real; test-doctor checks it against the entry file. A usage block or rule table counts, so the existing READMEs here needed no change. No pkg-doctor rule: a heading check would be a fragile gate. agents-doctor needs nothing for this.
