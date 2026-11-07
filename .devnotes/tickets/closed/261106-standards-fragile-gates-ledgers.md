---
title: Principles: no fragile gates, append-only ledgers
status: closed
track: standards
created: 2026-11-06
updated: 2026-11-07
---

Survey ideas 7 and 8: checks fail only on real damage, never on mtimes, paths or hashes; paid or hand-made data goes in append-only ledgers.

Owner (2026-11-06): "ticket the ones that are in line with our philosophy and are clearly additive and good common sense to adopt and inline with broader community concensus of process that works. Park the idea that are good as optional clamps that make more sense once your strap on a collaboration platfom like github and additional developers requiring a pr ceremony."
Tests (owner): "effective documentation -- capture enough that it's useful"; "avoid tedium and pointless ceremony for no one"; "embrace what helps -- if traceability is easy and helpful then add that in; if it's noisy and wasteful then delete it or skip it."

## Done when

- [x] docs/principles.md gains both, small edit.

## Log

- 2026-11-06: filed from the owner's decisions on [the survey](../../projects/01-repo-survey/README.md).
- 2026-11-07: Closed (completed). docs/principles.md: "Domains own code" now says checks fail on real damage, never on an mtime, path or hash (provenance, logged, not gated); "Intent is the record" says paid or hand-made data goes in append-only ledgers. No skill change: the tools already follow it, and a repo's own ledgers stay in its AGENTS.md (tecmo's paid labels).
