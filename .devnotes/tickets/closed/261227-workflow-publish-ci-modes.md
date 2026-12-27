---
title: Add configurable publish.ciMode ("auto" | "pr-version") to vibes-config, vibes-publish, and repo-doctor
status: closed
track: workflow
created: 2026-12-27
updated: 2026-12-27
---

**Diagnosis:** Broken metaphor — `publish.prs: true` conflates "how PRs merge" with "where
versioning runs" ([project 11](../../projects/11-publish-alignment/README.md)).

Under ADR 0004, `vibes-publish ci` assumes versioning always happens locally on the feature PR
branch (`vibes-flow ceremony`), `release.yml` triggers only on `paths: ["**/CHANGELOG.md"]`, and
PRs must use merge commits. Merging a PR directly in GitHub UI (or with squash/rebase) publishes
nothing. Meanwhile, `vibes.schema.json` still describes ADR 0001's retired Version PR on
`publish.prs`.

Owner (2026-12-27): "Maybe option C is the best... I have always used option A but Option B was
where we landed after trying to get the earlier versions of vibes-repo released. Publishing on
merge to master is really nice IMHO, especially for my small hobby projects with no other users."

## Done when

- [ ] `@heygrady/vibes-config` (`vibes.schema.json` and TS/Py readers) adds `publish.ciMode` with
  enum `"auto" | "pr-version"` (defaulting cleanly so existing ADR 0004 repos do not break) and
  updates the stale `publish.prs` description.
- [ ] `vibes-publish ci` (`decideCi` and `ci.ts`) supports both modes:
  - **`"pr-version"`** (ADR 0004): tags untagged versions on `main`'s merge commit, verifies/builds,
    publishes, pushes tags, creates GitHub Releases; pushes no commits to `main`.
  - **`"auto"`** (publish on merge to `main`): runs on `push: [main]`; if `planVersions` is empty
    (and no untagged versions), exits quickly as a no-op; otherwise runs `applyVersions` (manifests,
    changelogs, lockfiles, removing consumed `.changeset/*.md` overrides), builds, runs packed
    artifact verification, publishes in topological order, tags, pushes the version commit (with
    `[skip ci]`) and tags back to `main`, and creates GitHub Releases. Works with squash, rebase,
    or merge commits.
- [ ] `repo-doctor`'s `ci-workflow` rules validate each mode's actual invariants (`paths:
  ["**/CHANGELOG.md"]` required only for `"pr-version"`; `push: [main]` + push permissions/bypass
  checked for `"auto"`).
- [ ] Record an ADR amending ADR 0004 to document both modes and when a repo picks each.
- [ ] Retire or clearly fence obsolete migration shims (`closeVersionPr`, stale `VERSION_BRANCH`
  comments, `vibes-publish changeset` alias) where no active repo needs them.
- [ ] Pure decision tests (`decideCi`) and integration tests cover both `"auto"` and `"pr-version"`
  end to end, including no-op runs, partial-publish reruns, and `.changeset/*.md` override
  consumption.

## Log

- 2026-12-27: Filed from [project 11](../../projects/11-publish-alignment/README.md). Owner chose
  Option C (`ciMode`: `"auto"` | `"pr-version"`).
- 2026-12-27: Added `publish.ciMode` (`"auto"` | `"pr-version"`) to `@heygrady/vibes-config`
  (cleaning stale ADR 0001 `publish.prs` docs), implemented combined `[skip ci]` release commit in
  `version.ts` (`combinedCommit: true`), implemented `auto` vs `pr-version` in `ci-facts.ts` and
  `ci.ts`, updated `repo-doctor` `ci-workflow` rules for both modes, added unit + integration tests,
  and recorded ADR 0007. Closed (completed).
