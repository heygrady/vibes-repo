---
title: "git-hooks: the pre-push guard reads protected branches from vibes.json prs, not a second file"
status: open
track: standards
created: 2026-11-08
updated: 2026-11-08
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

## Fix

- git-hooks: with `prs: true` in `vibes.json`, `main` (the remote's default branch) is protected
  without a second file; `protectedBranches` stays as the override. One source of truth.
- `vibes-hooks install` writes every hook it runs (pre-push included), and `pkg-doctor` (or
  repo-doctor) flags a repo with `prs: true` whose `.githooks/pre-push` is missing.
- `vibes-flow branch`: a readable refusal for a bad slug; consider allowing dots.
- Note for the owner: GitHub branch protection on `main` for the PR repos (repo settings).

## Done when

- [ ] The guard protects `main` from `prs: true` alone, with a test.
- [ ] The missing-hook check, with a test.
- [ ] The slug refusal names its rule.
