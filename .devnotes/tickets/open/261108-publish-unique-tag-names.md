---
title: "publish/pkg-doctor: tag names must be unique per repo; check before versioning"
status: open
track: tooling
created: 2026-11-08
updated: 2026-11-08
---

Found by tecmo's first ceremony (report `.devnotes/reports/2026-11-08-publish-tag-folder-collisions.md`): tags are `<folder>@<version>`, and tecmo has eleven folder names that exist in more than one of apps/, packages/ and tools/ (scouting-block-flow, balance-simulation, edition, ...). The version step committed and tagged package by package, then hit `fatal: tag 'scouting-block-flow@0.1.0' already exists` partway, which left 29 local version commits and tags and a branch that a rerun cannot resume from. That is missing policy plus a non-atomic step.

## Done when

- [ ] pkg-doctor has a rule (error, no auto-fix) that workspace folder names are unique across apps/, packages/ and tools/, because the folder is the tag's identity;
- [ ] `vibes-publish version` plans every tag first and refuses before any commit when a tag would collide or already exists (names each one);
- [ ] a failure mid-version leaves the tree and tags as they were, or the step resumes cleanly (flow's record knows which packages are done).

## Log

- 2026-11-08: filed by the football-scans documents lead; tecmo runs its first ceremony with `--no-version` meanwhile and renames its folders as a repo job (tecmo ticket 261108-repo-unique-workspace-folders).

- 2026-11-08 (tecmo PR #1 ceremony, `--no-version`): the release step still pushed 7 tags (`scouting-ml-api@0.1.0`, `player-appearance@0.1.0`, `span-models@0.1.0`, ...), the untagged current versions of packages with unique folder names. Decide and document: does `--no-version` mean "tag nothing", or "tag current versions that lack a tag" (then say so in `docs/run.md` and skip any folder name that collides)? Today it is undeclared behavior.
