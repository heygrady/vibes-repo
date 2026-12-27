---
name: publish
description: Publish packages in a vibes-style repo - version (compute the bumps from conventional commits since each package's tag, then write bumps, CHANGELOGs, a chore(version) commit and a <folder>@<version> tag per package) then release (three stages, one per environment - local, github with an upstream, web host by CI - each run or an explicit no-op) - as part of branch finishing; in GitHub mode CI on main versions into a version PR and publishes when it merges (vibes-publish ci). Use when the owner says something is ready to release ("the v9 corpus is ready", "release the vNext block-type model"), when asked to "publish", "version the packages", "cut a release" or "bump the versions", or to read what the next versions would be.
---

# Publish

Three words, one meaning each (owner, 2026-11-06):

- **version**: update every package's version from git history (bumps, CHANGELOGs, the
  version commit, tags; [ADR 0003](../../docs/decisions/0003-versions-from-git-history.md));
- **release**: make sure the packages and apps are at their destination (a registry, an app
  platform; locally, nothing beyond the version commit and tags);
- **publish**: this skill, both in that order, as part of branch finishing.

Nobody picks numbers. Conventional commits decide the bumps, and a bumped package's published
dependents get a patch (the `toolchain` skill, Versions). Nothing is kept between commits: the
plan is read from git when you ask. Hand-written overrides in `.changeset/` are the exception. The flow is the same with or without GitHub; the stages a repo lacks are no-ops (The stages).

## When

When there is something to hand to a consumer: a model, a corpus version, a package another
repo pins. There is no schedule; the owner's word ("ready to release") is the moment. Not every
finish publishes. Versions iterate only here and at a release ceremony, and a ceremony versions
whatever the commits compute, one package or six (owner, 2026-11-08: "Not a problem", about a
ceremony versioning six packages). In GitHub mode the moment is the ceremony: it versions on the PR, and the merge releases it (GitHub mode, below).

## The happy path (local)

1. **Look.** `yarn vibes-publish status`: one line per package, `block-store 0.1.0 -> 0.2.0
   (minor) from 4 commit(s) since block-store@0.1.0`. Nothing listed means nothing to version.
   A package with no tag yet counts every commit that ever touched its folder, bootstrap
   `feat(repo)` commits included: expected, and its first CHANGELOG shows them.
2. **Commit everything first** (the commit pass): the version step refuses to write over
   uncommitted manifests, CHANGELOGs or overrides.
3. **It is a repo job.** One line in today's log: `- REPO JOB: publish, HH:MM, about 1 min.`
   It touches every versioned package's manifest and CHANGELOG at once.
4. **Version.** `yarn vibes-publish version`: per package the manifest version, a CHANGELOG
   section, `uv.lock` for a uv member, the applied overrides removed, then its own
   `chore(version): <folder>@<version>` commit and annotated tag `<folder>@<version>`: one commit
   and tag per package, not one for the run.
5. **Release.** `yarn vibes-publish release`: the stages below, each printing `run` or
   `no-op: <reason>`. What reaches another repo (the `cross-repo` skill):
   - **TS packages** another repo uses go to GitHub Packages from `release:destinations`
     (the registry step; the package setup: toolchain `references/sharing.md`). The repo opts
     in with `publish.strategy: "registry"` and the script.
   - **Python packages** need nothing more: the `<folder>@<version>` tag is the release, and
     consumers pin a git source to it once the GitHub stage has pushed it.
6. **Log it done**, with the versions: `- REPO JOB done: publish (block-store@0.2.0, ...)`.
   A package another repo uses: hand that repo's active session the bump (`cross-repo` skill,
   Messages), unless its pointer ticket already says to bump on this version.
   Before a release of a package with slow tests, or an app with e2e tests, run the slow or
   e2e gate (`test-doctor` skill, Tiers).

## Release cascade (upgrade by default)

When publishing a new **dataset, corpus, or model version**, a release is not finished until its
cascade is accounted for (owner, 2026-12-16):

1. **Upgrade live consumers by default:** find readers of the previous version and point them at
   `current` (or the new version); only frozen evals/backtests pin an older version, with a ticket.
2. **Retire superseded scratch and replicas in the same pass:** once the winner is verified on its
   record volume, expire or remove the training run's local pulls (`asset.json` `until = today`),
   bound rollbacks (`keep 1` per partition/year), and prune old host replicas (`current + previous`).
3. **Retire the jobs of what it replaced:** one spec per purpose with the version as a value, so a promotion changes a
   default. Specs, scripts and old data that only the replaced version used go in the same pass.
4. **Surface staleness loudly:** downstream products record their input digests and warn/refuse
   when built against a superseded upstream.

One package only? There is no per-package flag: everything with changes is versioned together,
everything with commits since its tag. A package that should wait is not committed to yet.

## The stages

Publishing has one perspective per environment (owner, 2026-11-07), and **a stage whose
precondition is missing is a no-op that says why**, never a silent skip (the explicit no-op
rule: cli-feature skill). `vibes-publish release` prints every stage and step; the facts come
from `vibes.json` `publish` and `apps` (toolchain `references/vibes-config.md`) and from git.

| Stage | Runs when | Steps (each `run` or `no-op: <reason>`) |
| --- | --- | --- |
| **local** | always | fully committed (else it refuses); build (the root `build` script, if any); branch (a non-main branch is merged into `main`, unless it goes through a PR); tags (untagged versions); finish (the merged branch deleted) when there is no GitHub stage |
| **github** | an upstream: `publish.remote` (default `origin`) is not `none` and exists in git, and `publish.push` is not false (default true; `--push`/`--no-push` for one run) | on `main`: push HEAD and tags; wait for CI (`gh run watch` on the pushed commit's runs, only with `.github/workflows`); registry (`release:destinations`, with `strategy: "registry"`); resync `main` (`pull --ff-only`); finish the merged branch. From a branch with `publish.prs: true`: refuse if it holds a link to another repo (pin first), push it, open or reuse its PR, and stop: it never merges its own PR (`vibes-flow land` does; GitHub mode, below) |
| **web host** | an app in `vibes.json` `apps` with a host, the github stage ran, and the repo has workflows | nothing locally: CI deploys (e.g. the blog to Firebase), and the github stage's CI wait covers it |

**Brand steps.** Each brand `vibes.json` declares (`"brands"`) may add a release step per stage
for packages of its kinds (a model's hub upload in the github stage, say). Each stage that runs
ends with them, printed `<brand>/<step> <folder>: run` or `no-op: <reason>` like the built-in
steps; a declared brand that is not installed stops the release before anything runs (vibes-repo
pkg-doctor `docs/brands.md`).

So: **no upstream** is a local build, branch finishing and tags. **An upstream** adds push,
wait for CI, resync and finish. **A web host** is deployed by CI. `publish.remote: "none"`
opts a repo out of GitHub fully, even with a remote (by default repos use GitHub for backup and
orchestration). In CI (`vibes-publish ci`) the waits and the resync are no-ops: it does not
wait on itself. A red CI run stops the release after the push, with `gh`'s message.

**GitHub mode** (`publish.prs: true`; work-loop `references/github-mode.md`): two CI modes via
`vibes.json` `publish.ciMode` (no version PR):

- **`"pr-version"` (default):** for strict PR-only repos with zero ruleset bypasses. The ceremony
  versions on its PR branch with no tags (`vibes-publish version`), `release.yml` filters on
  `paths: ["**/CHANGELOG.md"]`, tags the merge commit, runs `yarn build` + `vibes-publish verify`,
  publishes in topological order, pushes tags, and creates GitHub Releases. `vibes-flow land`
  watches that run when the PR changed a `CHANGELOG.md`.
- **`"auto"` (standalone, publish on merge to `main`):** for repos that merge PRs directly (squash,
  rebase, or merge commit) with no `vibes-flow` ceremony. `release.yml` runs on `push: [main]` with
  no path filter; `vibes-publish ci` versions pending conventional commits (and `.changeset/*.md`
  overrides) in one `chore(release): publish N package(s) [skip ci]` commit, builds, runs
  `vibes-publish verify`, publishes in topological order, tags, pushes `HEAD` and tags, and creates
  GitHub Releases. When nothing is pending it exits as a no-op.

Standalone repos can also wire `yarn vibes-publish check-commit "$1"` into `.vite-hooks/commit-msg`
to validate commits with the same parser, with zero dependency on `vibes-flow` or `@commitlint/*`.
The workflow, split install/publish tokens, and npmjs `--provenance`: vibes-repo
`packages/publish/docs/ci.md` and `docs/standalone.md`. The changesets CLI and `changesets/action`
are not used. Outside GitHub mode the ceremony versions on the branch and runs `release` after the
merge (work-loop `references/github-mode.md`).

## Good to know

- **The contract** (which domains publishing mixes, what "private" means, the family's app
  hosts, what to do when a release goes wrong): [references/contract.md](references/contract.md).
  In short: every workspace outside `apps/` is a published library; apps are tagged and deployed;
  a failed release is finished by fixing forward, never by rewriting.
- **What the repo publishes is `vibes.json` `publish`**: `strategy` `none` (never versioned),
  `tags` (version commits and tags only) or `registry` (tags plus native topological
  `yarn workspaces foreach -Apt --no-private npm publish --tolerate-republish`, with
  `release:destinations` as an optional override), `ciMode` (`"pr-version"` or `"auto"`),
  `provenance` (`--provenance` for npmjs OIDC), `destinations` naming where releases go, and `push`,
  `remote` and `prs` for the github stage (the fields: toolchain `references/vibes-config.md`).

- **Going to 1.0.0**, or any bump the commits did not earn: a hand-written override in the
  changesets file format, in the one flat `.changeset/` folder for every language
  (`.changeset/<any-name>.md`, frontmatter `"<package name>": major`, then a summary). Any file
  there is an override whatever its name. It is applied as written, its summary lands in the
  CHANGELOG's Notes, and the version step removes it. Files left by the old post-commit hook
  (summary "Commits to <dir> since <base>, kept by vibes-publish:") are ignored, then removed by
  the version commit; `.changeset/python/` is still read during the migration, with a warning.
- **The opt-in is `vibes.json` `publish.strategy`** (`tags` or `registry` version; `none` never
  versions, and `status` prints `versioning is off (...)`). `.changeset/config.json` is only a
  fallback when there is no valid `vibes.json`, with a warning; a leftover one with `fixed`,
  `linked` or `ignore`, or a `.changeset/pre.json`, warns and is never honoured.
- **`vibes-publish changeset` is a deprecated alias** of `status` (a note on stderr).
- **Commits are the input**, so one strict Conventional Commits parser (`messageProblems`,
  `parseCommit` in `@heygrady/publish`) serves `vibes-publish`, `vibes-flow commit` and the
  commit-msg hook. Old loose headers (`feat:x`, `Fix(y): z`) still count for their bump;
  `status` warns about them on stderr.
- **Every package is tagged, private ones included.** Version numbers come only from
  conventional commits (or an override): never hand-set one in a manifest.
- **A bad version** is fixed by a new one, never by moving a tag or rewriting a commit.
- Tags are local until a push; `--follow-tags` pushes only annotated tags on the pushed branch.

## Diagnostics

If the repo's `AGENTS.md` says `Diagnostics: on`, end with the diagnostic turn
([work-loop/references/diagnostics.md](../work-loop/references/diagnostics.md)).
