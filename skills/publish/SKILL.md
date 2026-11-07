---
name: publish
description: Publish packages in a vibes-style repo - version (apply the changesets kept from conventional commits: bumps, CHANGELOGs, a chore(version) commit and a <folder>@<version> tag per package) then release (tags, the repo's destinations, a push only where the repo pushes) - as part of branch finishing. Use when the owner says something is ready to release ("the v9 corpus is ready", "release the vNext block-type model"), when asked to "publish", "version the packages", "cut a release" or "bump the versions", or to read what the next versions would be.
---

# Publish

Three words, one meaning each (owner, 2026-11-06):

- **version**: update every package's version from its changesets (bumps, CHANGELOGs, the
  version commit, tags);
- **release**: make sure the packages and apps are at their destination (a registry, an app
  platform; locally, nothing beyond the version commit and tags);
- **publish**: this skill, both in that order, as part of branch finishing.

Nobody picks numbers. Conventional commits decide the bumps (the `toolchain` skill, Versions),
and the commit hooks keep `.changeset/` up to date as commits land. Publishing applies what is
already there. The flow is the same with or without GitHub, with much less ceremony locally.

## When

When there is something to hand to a consumer: a model, a corpus version, a package another
repo pins. There is no schedule; the owner's word ("ready to release") is the moment. Not every
finish publishes.

## The happy path (local)

1. **Look.** `yarn vibes-publish status`: one line per package, `block-store 0.1.0 -> 0.2.0
   (minor) from 4 commit(s) since block-store@0.1.0`. Nothing listed means nothing to version.
   A package with no tag yet counts every commit that ever touched its folder, bootstrap
   `feat(repo)` commits included: expected, and its first CHANGELOG shows them.
2. **Commit everything first** (the commit pass): the version step refuses to write over
   uncommitted manifests, CHANGELOGs or changesets.
3. **It is a repo job.** One line in today's log: `- REPO JOB: publish, HH:MM, about 1 min.`
   It touches every versioned package's manifest and CHANGELOG at once.
4. **Version.** `yarn vibes-publish version`: per package the manifest version, a CHANGELOG
   section, `uv.lock` for a uv member, the used changesets removed, then its own
   `chore(version): <folder>@<version>` commit and annotated tag `<folder>@<version>`: one commit
   and tag per package, not one for the run.
5. **Release.** `yarn vibes-publish release`. It tags anything untagged, runs the root
   `release:destinations` script if the repo has one, and pushes when `vibes.json` says
   `publish.push: true` (football-scans pushes `main` as a backup; vibes-repo has no remote;
   `--push` or `--no-push` overrides it for one run). What reaches
   another repo (the `cross-repo` skill):
   - **TS packages** another repo uses go to GitHub Packages from `release:destinations`
     (`yarn build && yarn workspaces foreach -A --no-private npm publish --tolerate-republish`;
     the package setup: toolchain `references/sharing.md`). The repo opts in by having the
     script and naming the destination in `vibes.json` `publish.destinations`; its
     `visibility` there says whether it is public.
   - **Python packages** need nothing more: the `<folder>@<version>` tag is the release, and
     consumers pin a git source to it. In a repo with a remote, `--push` is what makes the tag
     fetchable; without one, consumers on this machine read it from the local checkout.
6. **Log it done**, with the versions: `- REPO JOB done: publish (block-store@0.2.0, ...)`.
   A package another repo uses: hand that repo's active session the bump (`cross-repo` skill,
   Messages), unless its pointer ticket already says to bump on this version.
   Before a release of a package with slow tests, or an app with e2e tests, run the slow or
   e2e gate (`test-tiers` skill).

One package only? There is no per-package flag: everything with changes is versioned together,
which is what changesets does too. A package that should wait is not committed to yet.

## GitHub mode

Same commands; the changesets action runs them on `main` after a PR lands
(`work-loop/references/github-mode.md`). The workflow is in vibes-repo
`packages/publish/docs/release.md`: `vibes-publish changeset`, then `changesets/action` with
`version: yarn vibes-publish version --no-commit` and `publish: yarn vibes-publish release --push`.
The action opens a "version packages" PR; merging it is the release.

## Good to know

- **What the repo publishes is `vibes.json` `publish`**: `strategy` `none` (never versioned),
  `tags` (version commits and tags only) or `registry` (tags plus `release:destinations`),
  with `destinations` naming where releases go and `push` the backup (toolchain
  `references/vibes-config.md`).

- **Going to 1.0.0**, or any bump the commits did not earn: a hand-written changeset
  (`.changeset/<any-name>.md`, `"<package name>": major`, a summary). It is applied as written
  and its summary lands in the CHANGELOG's Notes.
- **Kept changesets** (`.changeset/<folder>.md`, `.changeset/python/<folder>.md`) are rewritten
  from git; editing them does nothing lasting. Out of date (a hook skipped)? `yarn vibes-publish
  changeset`, or nothing at all: the version step recomputes from git.
- **Every package is tagged, private ones included.** `.changeset/config.json` carries
  `"privatePackages": { "version": true, "tag": true }`; copy it from vibes-repo (it is the
  template) and never leave `tag` false. Version numbers come only from conventional commits
  through changesets: never hand-set one in a manifest.
- **A bad version** is fixed by a new one, never by moving a tag or rewriting a commit.
- Tags are local until a push; `--follow-tags` pushes only annotated tags on the pushed branch.

## Diagnostics

If the repo's `AGENTS.md` says `Diagnostics: on`, end with the diagnostic turn
([work-loop/references/diagnostics.md](../work-loop/references/diagnostics.md)).
