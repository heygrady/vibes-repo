---
title: "The template's @heygrady pins follow each release (a bump PR in vibes-repo-example)"
status: closed
track: standards
created: 2026-12-03
updated: 2026-12-03
---

## Why

`new-repo` copies the template's `yarn.lock`. On 2026-12-03, an hour after the first-push and
done-line fixes were released, the template still locked flow 0.11.1, git-hooks 0.7.3,
repo-doctor 0.13.0 and skills 0.11.4, so a repo started then would have hit both bugs again.
Bumped by hand (heygrady/vibes-repo-example PR #1). Stop-gap in place: repo-create step 1 runs
`yarn up '@heygrady/*'` in the new repo. Dependabot does not see GitHub Packages without a
registry secret, and the template has none.

## Done when

- [ ] After vibes-repo's publish step (release.yml, the version PR merged), CI opens a PR in
      `heygrady/vibes-repo-example` that runs `yarn up '@heygrady/*'` (a token with `repo` on the
      template, as a vibes-repo secret: the owner sets it), and the template's CI checks it.
- [ ] Merged on green (the template has no required checks); or a dependabot config with a
      GitHub Packages registry, if that proves simpler. Decide in the ticket.
- [ ] repo-create's `yarn up` stays as the belt to these braces, or goes, decided here.

## Log

- 2026-12-03: filed (owner: "Do it", on the review's list); the hand bump is template PR #1.
- 2026-12-03: closed, not doing (owner: "That seems extra. It's fine, we don't need to obsessively
  keep this up to date."). The template is bumped by hand when convenient; repo-create step 1's
  `yarn up '@heygrady/*'` is what keeps a new repo current.
