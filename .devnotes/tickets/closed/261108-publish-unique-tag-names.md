---
title: "publish/pkg-doctor: tag names must be unique per repo; check before versioning"
status: closed
track: tooling
created: 2026-11-08
updated: 2026-11-09
---

Found by tecmo's first ceremony (report `.devnotes/reports/2026-11-08-publish-tag-folder-collisions.md`): tags are `<folder>@<version>`, and tecmo has eleven folder names that exist in more than one of apps/, packages/ and tools/ (scouting-block-flow, balance-simulation, edition, ...). The version step committed and tagged package by package, then hit `fatal: tag 'scouting-block-flow@0.1.0' already exists` partway, which left 29 local version commits and tags and a branch that a rerun cannot resume from. That is missing policy plus a non-atomic step.

Diagnosis (rubric review, 2026-11-09): missing policy (the folder is a package's identity in the
repo: its tag, its kept changeset and its commit scope, so uniqueness is a workspace-contract rule)
plus a plain bug (the version step checked tags one at a time instead of planning them first).

## Done when

- [x] pkg-doctor has a rule (error, no auto-fix) that workspace folder names are unique across apps/, packages/ and tools/, because the folder is the tag's identity;
- [x] `vibes-publish version` plans every tag first and refuses before any commit when a tag would collide or already exists (names each one);
- [x] a failure mid-version leaves the tree and tags as they were, or the step resumes cleanly (flow's record knows which packages are done).
- [x] Decide and document what `--skip-version` means for the release step: tag nothing, or tag
      current versions that lack a tag (today it does the latter, undocumented).

## Log

- 2026-11-08: filed by the football-scans documents lead; tecmo runs its first ceremony with `--no-version` meanwhile and renames its folders as a repo job (tecmo ticket 261108-repo-unique-workspace-folders).

- 2026-11-08 (tecmo PR #1 ceremony, `--no-version`): the release step still pushed 7 tags (`scouting-ml-api@0.1.0`, `player-appearance@0.1.0`, `span-models@0.1.0`, ...), the untagged current versions of packages with unique folder names. Decide and document: does `--no-version` mean "tag nothing", or "tag current versions that lack a tag" (then say so in `docs/run.md` and skip any folder name that collides)? Today it is undeclared behavior.
- 2026-11-09: boxes 1-3 done (Opus): pkg-doctor `folder-name` (error, loose-mode `off` with a reason), `vibes-publish version` plans every tag and refuses before writing on a shared folder name or an existing tag, a mid-version rerun continues (tested). tecmo fails `folder-name` at its next pkg-doctor bump until its rename job lands.
- 2026-11-09: Decided: `--skip-version` means no new versions, not no tags. The release tags every manifest version that lacks its tag, whatever set it, because a version without its tag is a release left undone; collisions are now refused by `folder-name` and the version step's plan. Documented in flow `docs/run.md` (step 5) and publish `docs/release.md`. Closed (completed).
