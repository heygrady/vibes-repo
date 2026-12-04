---
title: "The first push of main to a new remote has no path past the pre-push guard"
status: open
track: standards
created: 2026-12-03
updated: 2026-12-03
---

## Why

Putting the template on GitHub (`261203-standards-template-on-github`): the git-hooks pre-push guard
refuses any push to `main` ("it changes only by merged PR"), but a new, empty remote has no `main`
for a PR to target. The only way through was `VIBES_HOOKS=off`, which an agent's permission check
rightly refuses as skipping oversight, so the owner had to push by hand. Every repo `repo-create`
puts on GitHub hits this (repo-create step 6a says to work on a feature branch from the first
commit, but says nothing about creating `main` on the remote).

## Done when

- [ ] The guard allows a push that creates `main` on a remote that has no `main` yet (the
      bootstrap), and still refuses every later push to it; test in git-hooks.
- [ ] repo-create says how the first push goes (`gh repo create --source . --push` or
      `git push -u origin main`, then the ruleset).

## Log

- 2026-12-03: filed; the owner pushed `vibes-repo-example`'s `main` with `VIBES_HOOKS=off`.
