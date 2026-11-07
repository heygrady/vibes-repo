---
title: How packages shared across repos depend on each other
status: open
track: standards
created: 2026-11-06
updated: 2026-11-06
---

vibes-repo packages are used in other repos through `yarn link --private` (a `portal:`
resolution plus a `"*"` devDependency). Inside vibes-repo, pkg-doctor's `node-internal-dep` rule
requires `workspace:*` between workspaces, but a `workspace:*` dependency cannot resolve once the
package is portal-linked into a customer. The publish work hit this: `@heygrady/git-hooks` loads
`@heygrady/publish` as an optional peer, and publish reads manifests itself instead of depending
on pkg-doctor ([report](../../reports/261106-football-scans-work-loop-release-versioning.md)).

Recommendation: a shared package depends on another shared package with `"*"` (or a peer), each
customer links both, and pkg-doctor accepts `"*"` for a workspace that the package's README marks
as shared. package-create step 5 and the toolchain skill's "Sharing across repos" say so.

## Done when

- [ ] Rule decided and written in toolchain (Sharing across repos) and package-create step 5.
- [ ] pkg-doctor's `node-internal-dep` follows it, with a test.
- [ ] git-hooks and publish use it (or keep the optional peer, with the reason written down).

## Log

- 2026-11-06: filed from the release-versioning diagnostic report.
