---
title: Adopt the standard in text-geometry and make it the repo template
status: closed
track: adoption
created: 2026-11-06
updated: 2026-11-06
---

Owner (2026-11-06): "text-geometry -- yes, I've been using it as a template so you should too. You own text-geometry as your repo template." First in the survey's adoption order; also fixes the pkg-doctor "docs/code-organization.md" hint. Idea 13 (`pkg-doctor new --dry-run` and template listing) folds in here.

Owner (2026-11-06): "ticket the ones that are in line with our philosophy and are clearly additive and good common sense to adopt and inline with broader community concensus of process that works. Park the idea that are good as optional clamps that make more sense once your strap on a collaboration platfom like github and additional developers requiring a pr ceremony."
Tests (owner): "effective documentation -- capture enough that it's useful"; "avoid tedium and pointless ceremony for no one"; "embrace what helps -- if traceability is easy and helpful then add that in; if it's noisy and wasteful then delete it or skip it."

## Done when

- [x] text-geometry on the standard: skills linked, AGENTS.md, code-rules, pkg-doctor, git-hooks, publish.
- [x] docs/adopting.md says new repos start from text-geometry.
- [x] `pkg-doctor new --dry-run` and template listing decided or added.

## Log

- 2026-11-06: filed from the owner's decisions on [the survey](../../projects/01-repo-survey/README.md).
- 2026-11-06: Done. text-geometry is on the standard (AGENTS.md + CLAUDE.md, skill links, code-rules, pkg-doctor, git-hooks and publish linked, hooks, changesets, test tiers in one root vite.config.ts, `Diagnostics: on`, standard devnotes); its own ticket is `text-geometry/.devnotes/tickets/closed/261106-repo-vibes-standard.md`. Fixed a real `formatAsciiBox` bug in both examples. `docs/adopting.md` gained "Start a new repo" and a Customers row. `pkg-doctor new --dry-run` and `--list` added; decided no template folders (`new` keeps generating a skeleton in code; the examples show filled-in packages); also fixed the CLI dropping a positional after a bare flag. code-rules hint now names AGENTS.md when no ownership doc exists. First practice publish in text-geometry: all four examples 0.1.0 -> 0.2.0, surfaced and fixed two publish bugs (local-date CHANGELOG, node deno.json version). Owner: "Practice on text-geometry where it won't be disruptive."
