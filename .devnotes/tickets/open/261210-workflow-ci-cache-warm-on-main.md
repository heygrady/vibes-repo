---
title: "CI caches never hit on a new PR: warm them on main in every repo with PR-only CI"
status: open
track: workflow
created: 2026-12-10
updated: 2026-12-10
---

## Problem

Lean CI runs on `pull_request` only. GitHub Actions caches are scoped: a PR's run reads its own
caches and `main`'s, never another PR's. With nothing ever running on `main`, `setup-node`
(`cache: yarn`) and `setup-uv` (`enable-cache`) save under each PR and every new PR starts cold.
Measured in tecmo-super-bowl (PR #12, run 48602540423): Install 68 s with "yarn cache is not
found" and "No GitHub Actions cache found" for uv (490 Yarn packages, 13 uv git builds).
`skills/toolchain/references/ci.md` ("Caching") assumes the caches hit.

## Plan

tecmo trials the fix first (its `261210-ci-speed`): `.github/workflows/cache-warm.yml`, on push
to `main`, installs only (Yarn + uv), so the caches are saved under `main`. Once tecmo shows the
first PR after a merge restoring both caches:

1. The workflow goes into vibes-repo-example (so new repos get it) and the toolchain CI reference
   (the Caching section says why caches need `main`).
2. `repo-doctor`'s `ci-workflow` check expects it where CI is PR-only.
3. Roll out to vibes-repo, vibes-model, football-scans, stock-vibes.

Cost: one install-only run per merge (~1-2 min); saves ~45 s on every PR.

## Done when

- [ ] tecmo shows a PR restoring both caches after a merge to `main`.
- [ ] Template, toolchain CI reference and repo-doctor carry it; the repos above have it.

## Log

- 2026-12-10: filed from tecmo's CI speed work (Deno exit session).
