---
title: "TS links as a set: linking a package links its workspace deps from the same checkout"
status: closed
track: standards
created: 2026-11-09
updated: 2026-11-09
---

**Diagnosis (coordinator, 2026-11-09):** missing policy in the cross-repo domain, the TS twin of
pinning a host release as a set ([261108-standards-pin-same-tag-for-workspace-deps](../closed/261108-standards-pin-same-tag-for-workspace-deps.md) for Python). The filed fix (hand-add a repo-doctor `portal:` to text-geometry and to new-repo's output) is narrow: it breaks again at the next internal dep. Broad fix: `link <name>` for a TS package also links every `workspace:` dependency it has in the same host checkout (a `portal:` resolution each, devDependency where a bin is needed), `links` and the `cross-repo-link` rule warn on a linked package whose host workspace deps are not linked too, and `new-repo` gets it by calling `link`. Pairs with [261109-standards-links-second-hop-visibility](../open/261109-standards-links-second-hop-visibility.md).

## Summary (as filed)

Following the `pkg-doctor` / `repo-doctor` split (ticket `261108-standards-repo-doctor-split.md`), `@heygrady/pkg-doctor` gained a dependency on `@heygrady/repo-doctor: workspace:*`.

Template repo `text-geometry` and repos generated via `repo-doctor new-repo` (or `pkg-doctor new-repo`) have resolutions pointing to `vibes-repo/packages/pkg-doctor`, but lack:
1. `@heygrady/repo-doctor: "*"` in `devDependencies`
2. `@heygrady/repo-doctor: "portal:<vibes-repo>/packages/repo-doctor"` in `resolutions`

When `yarn` runs in `text-geometry` or newly bootstrapped repos, Yarn fails with:
```
Error: @heygrady/repo-doctor@workspace:*: Workspace not found (@heygrady/repo-doctor@workspace:*)
```

## Impact

- `text-geometry` cannot run `yarn` cleanly.
- `yarn repo-doctor new-repo <path>` generates repos where the initial `yarn && uv sync` fails out of the box.

## Suggested Fix

1. Update `~/projects/_fun/text-geometry/package.json`:
   - Add `"@heygrady/repo-doctor": "*"` to `devDependencies`.
   - Add `"@heygrady/repo-doctor": "portal:/Users/heygrady/projects/vibes-repo/packages/repo-doctor"` to `resolutions`.
2. Update `packages/repo-doctor/src/repo/` (or wherever `new-repo` / template handling updates `package.json` resolutions / deps) to ensure `@heygrady/repo-doctor` is included when linking against a local vibes-repo checkout.

## Done when

- [x] `link` of a TS package links its same-host `workspace:` deps with it; test.
- [x] `links` / `cross-repo-link` warn on a missing one, naming the `link` that fixes it; test.
- [x] Linked customers (football-scans, text-geometry) get a pointer: rerun `yarn pkg-doctor link pkg-doctor` after the release (integration of a feature we launched).

## Log

- 2026-11-09: filed (by another session) after pkg-doctor 0.13.0 depends on repo-doctor `workspace:*`. Reworked per the rubric: a set rule, not a per-repo resolution.
- 2026-11-09: boxes 1-2 on `feat/repo-doctor-rules` (repo-doctor `src/links/ts-set.ts`). `link` of a TS package also writes a `portal:` resolution for each `workspace:` dep it installs (`dependencies`, `optionalDependencies`, `peerDependencies`, transitively) from the same checkout; only the named package gets the `"*"` declaration, since a resolution alone resolves the dep (checked with Yarn 4.18 offline). `partialLinks` finds a portal whose set is incomplete, standing links included: a `cross-repo-link` warning (key `link-set <name>`) and a `warn:` line in `links`, each naming `pkg-doctor link <dir>`. `new-repo` relinks any partial set the template carries through `link` (report `linked:` lines). Tests: `tests/links/ts-set.test.ts`. The repo-doctor bin in a customer (a devDependency) stays pass 9 of the split. Customer repos untouched.
- 2026-11-09: box 3: pointers filed after the release (pkg-doctor 0.14.0, repo-doctor 0.4.0): `~/projects/_fun/football-scans/.devnotes/tickets/open/261107-repo-cross-repo-policy.md` (a line on its cross-repo ticket) and `~/projects/_fun/text-geometry/.devnotes/tickets/open/261109-repo-link-repo-doctor.md` (new); both uncommitted, their agents' to commit.
- 2026-11-09: Closed (completed).
