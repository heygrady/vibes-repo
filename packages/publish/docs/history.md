# Versions from git history (`src/history.ts`, `src/pending.ts`, `src/changesets.ts`, `src/opt-in.ts`)

Git history is the only input to a bump ([ADR 0003](../../../docs/decisions/0003-versions-from-git-history.md)):
each package's conventional commits since its last version, plus any hand-written override in
`.changeset/`. Nothing is kept per commit: no post-commit pass, no `chore(<folder>): update
changeset` commits, and the changesets CLI is not used.

## The opt-in

`vibes.json` `publish.strategy`: `tags` or `registry` versions, `none` never does (`status` says
`versioning is off (...)`; `version` and `ci` plan nothing). A repo with no valid `vibes.json`
falls back to the old opt-in, `.changeset/config.json`, with a warning to move it. Warnings, on
stderr from `status` and `version` and in `ci`'s lines, never silence:

- a leftover `.changeset/config.json` with `fixed`, `linked` or `ignore` (never honoured: every
  package versions on its own), or a `.changeset/pre.json` (no prerelease versions);
- files under `.changeset/python/`, the old layout (still read, for one release).

repo-doctor's `changesets` rule flags the same leftovers, with the steps.

## The last version (lerna's way)

1. the tag `<folder>@<version>` for the manifest's current version, when it exists;
2. else the last commit that changed the manifest's version (its value, not just its line: a
   key sort moves the line without changing anything);
3. else the start: every commit to the folder counts (the manifest's creation set the version).

## The commits

`git log --no-merges <base>..HEAD -- <folder>`: every commit that touched the folder, whatever
its scope, parsed by the one Conventional Commits parser (`src/commits.ts`, [policy.md](policy.md)).
The bumping ones, newest first, are the package's pending commits and its CHANGELOG lines.

## Overrides: one flat `.changeset/`

A hand-written file in the changesets format, for any language: frontmatter bumps by package
name, then a summary that goes into the CHANGELOG's Notes.

```markdown
---
"@heygrady/publish": major
---

The 1.0.0 release: the version API is stable.
```

For going to 1.0.0 (a `major` is not adjusted for 0.x), forcing a bump with no bumping commit,
or a release note. The version step applies it and removes it with the last package it names.
`.changeset/python/` is read too during the migration.

## The switch (branches made under the old hooks)

Branches cut before the switch may carry kept changesets the old post-commit hook committed
(`.changeset/<folder>.md`, `.changeset/python/<folder>.md`). They are told apart by their
summary, `Commits to <dir> since <base>, kept by vibes-publish:`, never read for a bump (they
were always recomputed from git), and removed by that package's version commit, as before. Any
other file, whatever its name, is an override. `tests/parity.test.ts` pins this: the versions,
CHANGELOGs, tags and removed files of a fixture with kept files, overrides in both folders,
0.x, a content package, cascades in both languages and loose old headers match what the old
code made (`tests/parity/*.golden.json`, recorded from it).

## Tests

`tests/parity.test.ts` (above). `tests/opt-in.test.ts`: the opt-in from `vibes.json`, `none`
off, the old config as a fallback that warns, the leftover-field warnings; `status` naming a
loose old header and its Markdown form. `tests/pending.test.ts`: the commits a package counts
(by folder, content packages' docs, from its tag). `tests/changesets.test.ts`: the file format,
both folders, kept files told apart by their summary.
