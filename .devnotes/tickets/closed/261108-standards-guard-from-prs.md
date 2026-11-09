---
title: "main by PR only in every repo: default pre-push guard, gh protect, slug refusal"
status: closed
track: standards
created: 2026-11-08
updated: 2026-11-09
---

Found 2026-11-08 (football-scans lead): a pkg-doctor bump went straight to vibes-package `main`
(`02d7aed`, CI green, logged there). Three things lined up:

1. `vibes-flow branch chore/pkg-doctor-0.6` refused the dotted slug and printed only the usage,
   so a chained `&&`/`;` command kept going on `main`. The refusal should name the rule (exit 2,
   "slug: letters, digits and dashes") and the agent's chain should stop on it.
2. The pre-push guard checks only `vibes-hooks.json` `protectedBranches`. vibes-package and
   football-scans had `vibes.json` `"publish": { "prs": true }` but no `vibes-hooks.json`, so the
   guard checked nothing. vibes-package also had no `.githooks/pre-push` tracked (football-scans
   neither). Both fixed by hand in those repos.
3. vibes-package `main` has no GitHub branch protection (the owner's setting).

Widened by the owner, 2026-11-08: "this is standard for all repos that use github and really for
all repos that's a better thing to do. feature branch ceremony is probably a good baseline
requirement to avoid footguns, even for local-only dev."

So the fix is not `prs`-gated: the guard protects `main` in every repo, and the GitHub ruleset
"main by PR only" (no bypass actors) is made by `pkg-doctor gh protect --apply`. It is active on
football-scans, vibes-repo, vibes-model and vibes-package (the lead). Local-only repos move to a
feature-branch hot branch at their next ceremony: `261108-standards-local-repos-feature-branch.md`.

## Fix (original, superseded in part by the above)

- git-hooks: with `prs: true` in `vibes.json`, `main` (the remote's default branch) is protected
  without a second file; `protectedBranches` stays as the override. One source of truth.
- `vibes-hooks install` writes every hook it runs (pre-push included), and `pkg-doctor` (or
  repo-doctor) flags a repo with `prs: true` whose `.githooks/pre-push` is missing.
- `vibes-flow branch`: a readable refusal for a bad slug; consider allowing dots.
- Note for the owner: GitHub branch protection on `main` for the PR repos (repo settings).

## Done when

- [x] The guard protects `main` by default in every repo; `protectedBranches` overrides, `[]` opts out and says so once (tests).
- [x] `vibes-hooks install` writes pre-push (test); pkg-doctor `hooks` rule flags a missing `.githooks/pre-push` (test).
- [x] `pkg-doctor gh protect [--apply]`, idempotent, stub-`gh` tests, `packages/pkg-doctor/docs/gh.md`; new-repo lists it.
- [x] The slug refusal names its rule (exit 2); dots allowed (`chore/pkg-doctor-0.6`).
- [x] Skills: work-loop 1a and github-mode, repo-create, gh-repo.

## Log

- 2026-11-09: all five done-when boxes ticked (boxes read, code not re-verified). Closed; board row removed.
