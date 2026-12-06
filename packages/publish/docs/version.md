# The version step (`src/version.ts`, `src/changelog.ts`, `src/packages.ts`)

`vibes-publish version` updates every package's version from git history. Run it from the
`publish` skill, as part of branch finishing; `vibes-publish status` (or `version --dry-run`)
shows the plan and writes nothing.

## What it reads

- Each package's conventional commits since its last version, **from git**
  ([history.md](history.md)): the only input besides the overrides. Nothing when the repo does
  not version (`vibes.json` `publish.strategy` `none`).
- Every hand-written override in `.changeset/` (and `.changeset/python/` during the migration),
  applied as written (its bump is not adjusted for 0.x: writing `major` is how a package goes to
  1.0.0). A name no workspace has is an error. Kept changesets an old hook committed are skipped.

Per package the highest bump wins; next version by plain semver. Then dependents
(`src/dependents.ts`, [policy.md](policy.md)): every published package that depends on a bumped
one through `workspace:` (dependencies, optional, peer; a uv member's runtime requirements) gets
at least a patch, transitively. `status` names them: `flow 0.8.3 -> 0.8.4 (patch) from
dependency bumps: publish 0.6.0`. The plan runs dependencies first, so a dependent's version
commit and tag come after its dependencies'.

## What it writes, per package

1. the version in `package.json` or `pyproject.toml` (`[project] version`; only that line), and
   in a node package's `deno.json` when it has a `version` too, so Deno and Node agree;
2. a section at the top of `<folder>/CHANGELOG.md`: `## 0.2.0 (2026-11-06)` (the local date), then
   Breaking changes, Features, Fixes, Performance, Reverts (one line per commit,
   `- feat(x): ... (sha)`), then Notes (the hand-written summaries, then
   `Dependency bumps: <folder> <version>, ...` when workspace dependencies moved);
3. `uv.lock` for a uv member (`uv lock --offline`, then online; if both fail it says so and the
   lock is left to the commit pass);
4. removes the override files it used (one naming several packages goes with the last of them),
   and any kept changeset the old hook left for the package;
5. commits exactly those paths, `chore(version): <folder>@<version>`, and tags it
   `<folder>@<version>` (annotated, local).

One commit and one tag per package, so commits stay atomic by package and each tag names one
package. Yarn's lockfile does not record workspace versions, so it does not change.

## Safe on the hot branch

- It refuses to start when any file it would write (manifests, CHANGELOGs, override files,
  `uv.lock`) has uncommitted changes: run the commit pass first.
- It plans every tag, dependents' included, before it writes anything, and refuses (naming each) when a planned
  package's folder name is shared by another workspace (the folder is the tag's identity; also
  pkg-doctor's `folder-name` rule) or when any tag it would make already exists. Nothing is
  written or committed on a refusal.
- A failure partway (a hook, `uv lock`) leaves the packages already done committed and tagged,
  each whole; a rerun plans only the rest, since a versioned package has no commits since its tag.
- It commits with `--only` and its own paths, so others' staged work is untouched, and with
  `--no-verify` (nothing to format or check in a version bump).
- A concurrent commit simply lands in the next version: everything comes from commits.
- It never pushes; `vibes-publish release --push` does, in repos that push.

`--no-commit` writes the same files without committing or tagging. `--no-tag` makes the commits and no tags, for a branch
whose tags are made later, on `main` (what `vibes-publish ci` does, on the merge commit; the GitHub-mode ceremony runs the version step this way).

## Tests

`tests/dependents.test.ts` is the dependent-bump policy as a pure function, graph in and bumps
out (this repo's graph, transitive, a higher own bump kept, private, 0.0.0, a cycle).
`tests/version.test.ts` has the one wiring test: node dependencies, peer and dev ranges and a uv
member read from manifests, planned, applied, the CHANGELOG note and the tag order.
`tests/parity.test.ts` holds the release output to what the kept-changeset code made
([history.md](history.md), the switch).
