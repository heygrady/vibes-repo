---
title: Make vibes-* packages public on GitHub Packages (public-readiness review + publish decoupling)
status: open
track: standards
created: 2026-12-27
updated: 2026-12-27
---

**Diagnosis:** Visibility & dependency boundary ([project 11](../../projects/11-publish-alignment/README.md)).

`vibes-repo` is currently private, so `@heygrady/publish` and its peers publish as `access:
"restricted"` on GitHub Packages. Public consumer repos (`neat-js`, `hexagonoids`) can use a
personal `read:packages` token while this is sorted out, but `vibes-*` packages are meant to become
public on GitHub Packages (never npmjs.com directly) so public repos and external adopters can
install them cleanly.

Owner (2026-12-27): "NEVER directly to npmjs. We publish to github. Agreed. Vibes-repo is private
at the moment. I would like to make it public. That full review has not been finished... make that
part of the explicit plans for vibes-repo -- the vibes-* packages are meant to become public at
some point."

## Done when

- [ ] Complete the public-readiness review of `vibes-repo` (check for private repo names, personal
  hosts/paths, secrets, or internal notes; decide whether `vibes-repo` itself goes public or whether
  specific `vibes-*` packages are extracted).
- [ ] Audit `@heygrady/publish`'s dependency on `@heygrady/repo-doctor` (currently used only for
  `findWorkspaceDirs`, `normalize`, `pyDeclared`) so `@heygrady/publish` has a minimal, clean
  public dependency footprint.
- [ ] Switch `vibes-*` packages to `access: "public"` on GitHub Packages (`https://npm.pkg.github.com`).
- [ ] Remove temporary private-repo `HEYGRADY_TOKEN` workarounds from `neat-js` and `hexagonoids`
  once public (note: GitHub Packages still requires auth to read, using standard `GITHUB_TOKEN` in
  CI for public packages).

## Log

- 2026-12-27: Filed from [project 11](../../projects/11-publish-alignment/README.md) domain review.
