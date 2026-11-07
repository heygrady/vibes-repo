---
title: Release versioning - commits to version numbers and history
status: closed
track: standards
created: 2026-11-06
updated: 2026-11-07
---

Owner (2026-11-06): "What it looks like at the file and git level is all that really matters."
Owner wants, locally, "a publish commit and iterating the package numbers", and in GitHub mode
packages published to a registry and apps to their platforms, probably borrowing changesets.

## Why

Every package sits at 0.0.0 with no release history. A future `block-types` package should publish a
"block-types model vNext" with a number consumers can pin. The owner remembers a tool that turns
conventional commits into change files with code only; it exists (tone-studio
`generate-changesets.js`, neat-js `generate-change-files.js`) but is branch and PR shaped, and the
hot-branch workflow has no merge base.

## What we will do with the result

Findings and proposal: `.devnotes/projects/02-release-versioning/README.md`. If the owner agrees,
add `pkg-doctor version` (plan, read only) and `pkg-doctor release <pkg>` (manifest version,
CHANGELOG.md, uv.lock, release commit `chore(release): <pkg>@<x.y.z>`, tag `<pkg>@<x.y.z>`), a short
`release` skill for the ceremony, and a `--changesets` sink for GitHub-mode repos. Port the parser and
bump table from the tone-studio script.

## Done when

- [x] Owner answers the open questions in the README (2026-11-06, quoted there).
- [x] The shape (tags, commit message, CHANGELOG format, 0.x rules) is written into the standard:
  `toolchain` (Versions), the `publish` skill, `packages/publish/docs/`.
- [x] A dry run works on football-scans: `yarn vibes-publish status` prints a sane plan (7
  packages).
- [ ] One real version of a football-scans package lands as a `chore(version)` commit plus tag
  (when the owner says something is ready to release).

## Log

- 2026-11-06: Owner: "Changesets is perfect for that ... adopt a policy on top of our conventional
  commits ... use breaking as the major ... automate it so that the changesets file updates itself
  with each commit." Vocabulary version / release / publish; tags `<folder>@<version>`; push only
  where the repo pushes. Built `packages/publish` (`vibes-publish`), the `publish` skill, toolchain
  Versions; git-hooks post-commit runs the changeset pass. Adopted in vibes-repo and
  football-scans. Supersedes the "no change files locally" and pkg-doctor parts of the proposal.
- Open: whether `refactor`/`build` should ever bump (decided none for now); per-package publish
  (all-at-once today, as changesets does); the GitHub-mode workflow is documented, not run.
- 2026-11-06: First real version landed, in text-geometry (not football-scans): example-api, example-app, example-py, example-ts 0.1.0 -> 0.2.0, tags `<folder>@0.2.0`. Practice found two bugs, fixed in `packages/publish` with tests (CHANGELOG date was UTC, now local; a node package's deno.json version is now written). The football-scans item stays open.
- 2026-11-07: Closed (completed). What is left is not standards work: the shape is in the standard (toolchain Versions, the `publish` skill, `packages/publish/docs/`), proven by a real version in text-geometry with two bugs fixed. The football-scans first version lands when the owner says something there is ready (its AGENTS.md already points at the `publish` skill); the done-when item stays unticked as a record. Decided for now: `refactor`/`build` never bump; all-at-once publish, as changesets does.
