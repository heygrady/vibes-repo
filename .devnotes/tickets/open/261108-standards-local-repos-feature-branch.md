---
title: "Local-only repos move to a feature-branch hot branch"
status: open
track: standards
created: 2026-11-08
updated: 2026-11-08
---

Owner, 2026-11-08: "feature branch ceremony is probably a good baseline requirement to avoid
footguns, even for local-only dev." The baseline is now a feature-branch hot branch in every repo
(work-loop step 1a), `main` moving only by a local `--no-ff` merge at the release ceremony where
there is no GitHub. The pre-push guard now protects `main` by default.

Repos still on a hot branch `main` (Customers table, `docs/adopting.md`):

- `~/projects/_fun/text-geometry` (no remote; the template, so its AGENTS.md and the new-repo
  output set the example for copies)
- any other local-only customer without a feature branch (check each `AGENTS.md`)

Not done now: each repo adopts at its next ceremony, not by a flip.

## Done when

- [ ] Each local-only repo has cut a `<type>/<slug>` branch (`vibes-flow branch`) at its next
      ceremony and merged it back with `--no-ff`; `.githooks/pre-push` is installed (the pkg-doctor
      `hooks` rule is quiet).
- [ ] The Customers table's Mode column says so.
