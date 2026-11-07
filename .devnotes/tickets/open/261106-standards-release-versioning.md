---
title: Release versioning - commits to version numbers and history
status: open
track: standards
created: 2026-11-06
updated: 2026-11-06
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

- Owner answers the open questions in the README.
- The release shape (tags, commit message, CHANGELOG format, 0.x rules) is written into the standard.
- A dry-run `pkg-doctor version` works on football-scans and prints a sane plan.
- One real release of a football-scans package lands as a release commit plus tag.
