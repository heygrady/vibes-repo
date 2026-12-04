---
title: "The first push of main to a new remote has no path past the pre-push guard"
status: closed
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

- [x] The guard allows a push that creates `main` on a remote that has no `main` yet (the
      bootstrap), and still refuses every later push to it; test in git-hooks.
- [x] repo-create says how the first push goes (`gh repo create --source . --push` or
      `git push -u origin main`, then the ruleset).

## Log

- 2026-12-03: filed; the owner pushed `vibes-repo-example`'s `main` with `VIBES_HOOKS=off`.
- 2026-12-03: owner: "It seems like a bootstrapping issue or we can require an initial release to
  an empty main. Not sure what the ideal is." Chose the bootstrap: `prePush` allows a push to a
  protected branch whose remote sha is all zeros (the branch does not exist there), with a note
  naming `repo-doctor gh protect`; deletes and every later push still refused. Not an empty-main
  release: a second ritual (empty root commit, then a PR of the whole tree) that protects nothing,
  and GitHub's rulesets cannot protect a branch that does not exist either. Test in
  `tests/pre-push.test.ts`; docs/git-hooks.md; repo-create step 6a. Closed.
