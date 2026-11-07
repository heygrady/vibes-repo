---
title: How packages shared across repos depend on each other
status: closed
track: standards
created: 2026-11-06
updated: 2026-11-06
---

vibes-repo packages are used in other repos through `yarn link --private` (a `portal:`
resolution plus a `"*"` devDependency). Inside vibes-repo, pkg-doctor's `node-internal-dep` rule
requires `workspace:*` between workspaces, but a `workspace:*` dependency cannot resolve once the
package is portal-linked into a customer. The publish work hit this: `@heygrady/git-hooks` loads
`@heygrady/publish` as an optional peer, and publish reads manifests itself instead of depending
on pkg-doctor (release-versioning diagnostic report, since deleted; in git history at `1edabd8`).

Decision (owner, 2026-11-06): "Follow yarn conventions in typescript package. Maintain compat with yarn publish and yarn link. For uv, follow uv conventions." Tested in a scratch vibes-repo and customer: `workspace:*` stays (`yarn pack` rewrites it to the real version), and a portal-linked package's `workspace:*` dependency resolves when the customer links the dependency too (portal resolution plus `"*"` devDependency); with only one linked it fails with `Workspace not found`. So pkg-doctor's rule is unchanged, git-hooks depends on publish normally, customers link a package together with what it depends on.

## Done when

- [x] Rule decided and written in toolchain (Sharing across repos) and package-create step 5.
- [x] pkg-doctor's `node-internal-dep` unchanged: `workspace:*` is the answer, so no change needed.
- [x] git-hooks depends on publish (`workspace:*`). publish does not depend on pkg-doctor: it needs versions, which pkg-doctor's workspace scan does not carry, so it would not remove the duplicated reading.

## Log

- 2026-11-06: filed from the release-versioning diagnostic report.
- 2026-11-06: resolved by testing (see above); toolchain, package-create step 5 and docs/adopting.md updated; football-scans already links all four packages, no change.
