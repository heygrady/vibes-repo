---
title: Make vibes-* packages public on GitHub Packages (public-readiness review + publish decoupling)
status: closed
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

## Audit Findings (2026-12-27)

1. **Secrets, credentials, real IPs, personal emails: CLEAN (0 real leaks).**
   - Only secret-pattern hit in tracked files is a fake test fixture (`packages/repo-doctor/tests/registry/registry.test.ts:9`, `ghp_supersecretvalue123`).
   - Zero real Tailscale hostnames or private IPs (only fake `gpu-box.tail1234.ts.net` in tests).
   - Zero personal email addresses in tracked files (only `git@github.com` and `noreply.github.com`).
   - Git history scan shows no leaked keys or tokens.
2. **Private customer repo mentions & local paths (hygiene, not security):**
   - 306 tracked files mention private repo names (`stock-vibes`, `football-scans`, `tecmo-super-bowl`, `vibes-model`, `aps-mls-mpm`, `data-labelling-skill`): 60 in `packages/`, 43 in `skills/`, 8 in `docs/`, 195 in `.devnotes/`.
   - Older `.devnotes/` files (`projects/04-vibes-flow/survey.md`, several closed tickets) contain `/Users/heygrady/...` paths.
3. **Licenses & registry access (mechanical blockers):**
   - All 9 publishable TS packages (`code-rules`, `flow`, `git-hooks`, `pkg-doctor`, `publish`, `repo-doctor`, `test-live-data-vitest`, `vibes-config`, `skills`) have `"license": "UNLICENSED"` and `"publishConfig": { "access": "restricted" }`.
   - `vibes.json` has `"visibility": "private"`; repo has no root `LICENSE` file.
4. **`@heygrady/publish` → `@heygrady/repo-doctor` coupling (4 import sites):**
   - `packages.ts` & `scopes.ts`: `findWorkspaceDirs`
   - `ecosystems/uv.ts`: `normalize`, `pyDeclared`
   - `brand-release.ts`: `loadBrands`, `readKind`, brand types
   - Light enough to extract if splitting repos, or keep as-is if flipping `vibes-repo` public as a whole.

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
- 2026-12-27: Completed public-readiness audit (0 real secrets/emails/IPs; 306 files reference private repo names; all 9 TS packages are UNLICENSED/restricted; 4 import sites from publish -> repo-doctor). Waiting on owner decision: Path A (flip `vibes-repo` public in place with MIT license) vs Path B (extract public packages to a clean public repo).
- 2026-12-27: Owner leans Path A (MIT license; scrub old git history if needed) and asked a Gemini Helium (Low) swarm to generalize private repo names and `/Users/heygrady` paths across `packages/`, `skills/`, and `docs/`. 3-worker swarm cleaned 101 files (25 TS package files, 26 Python package files, 50 skills/docs files); only runtime `vibes-model` (`rig-core`/`host-core`) references and `CHANGELOG.md` history remain.
- 2026-12-27: Owner confirmed Path A ("Leave the history and lore"). Added root `LICENSE` (MIT), updated all 9 publishable packages to `"license": "MIT"` and `"access": "public"`, and set `vibes.json` `"visibility": "public"`. Ready for owner to flip `heygrady/vibes-repo` visibility to Public on GitHub (stop-list: repo settings / outward-facing visibility change), which will also unblock PR #321 with free public GitHub Actions minutes.
- 2026-12-30: `heygrady/vibes-repo` flipped to Public, PR #321 merged and published all 9 packages publicly on GitHub Packages under MIT, and both `hexagonoids` and `neat-js` installed `@heygrady/publish@0.16.0` cleanly. Closed (completed).
