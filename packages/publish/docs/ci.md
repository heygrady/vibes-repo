# The release on `main` (`vibes-publish ci`, `src/ci.ts`, `src/ci-facts.ts`)

GitHub mode (`vibes.json` `publish.prs`). Owner (2026-11-09): normal PR workflow; when the PR is
ready `gh` merges it; "the exact same as a local agent babysitting the ceremony but all of it in
code." Owner (2026-12-06), on the version PR's two release runs per ceremony: "a design flaw in
our current setup. Worth fixing." ([ADR 0004](../../../docs/decisions/0004-lean-ci-one-release-run.md)).
This step is CI's half; `vibes-flow ceremony` and `land` (flow `docs/run.md`) are the local half.

The ceremony versions on its PR: after its gate, `applyVersions(..., { tag: false })` makes one
`chore(version): <folder>@<version>` commit per bump (manifest, CHANGELOG, lockfile), and they
merge with the PR. The PR body lists the versions it sets. This step then tags and publishes
them: one release run per ceremony, no version PR.

## What one run does

The release workflow (vibes-repo's `.github/workflows/release.yml`) runs `yarn vibes-publish ci`
on a push to `main` that changes a `CHANGELOG.md` (`paths: ["**/CHANGELOG.md"]`: the version
step writes one per bump, so a merge that versioned nothing starts no run) and by hand
(`workflow_dispatch`). It reads, then decides (`decideCi`, pure), then acts, each step printing
`run (...)` or `no-op: <reason>`:

1. **Facts.** `releaseFacts` (the github and registry gates, the build script), the versions with
   no `<folder>@<version>` tag (`untaggedVersions`: a merged PR set these), the pending plan
   (`planVersions`: git history on `main`, and any override files), and a version PR left open
   from before (`gh pr list --head chore/version-packages --state open`).
2. **tag:** each untagged version is tagged on the merge commit that brought it to `main`
   (`landedAt`: the oldest first-parent commit of `main` descended from the commit that set it; a
   version set by a commit on `main`'s own first-parent line is tagged there).
3. **publish:** with the registry gate met and something tagged (or a run by hand): `yarn build`
   (when there is a root `build`) and `yarn release:destinations`.
4. **push tags:** only after publishing, so a failed publish leaves no tag on GitHub and a rerun
   tags and publishes again (already-published versions are skipped). Then the brands' `github`
   steps (`docs/release.md`, Brand steps).
5. **releases:** after the tag push, a GitHub Release for each pushed tag
   (`gh release create <tag> --title <tag> --verify-tag --notes <that version's CHANGELOG section>`;
   `--generate-notes` when the CHANGELOG has none). Idempotent: `gh release view <tag>` first, and
   a tag with a release is skipped. A run by hand also covers every package's current tag, so a
   release a failed run left out is made and none is made twice. A no-op outside GitHub mode and
   when `publish.strategy` is `none`. Python and TS packages alike (each reads its own
   `CHANGELOG.md`). `GH_TOKEN` (the release App's token, below) with `contents: write`.
6. **version PR:** a version PR left open from before is closed (`gh pr close --delete-branch`,
   with a comment); its bumps ride the next ceremony. Otherwise a no-op that says how many bumps
   are still pending on `main` (counted after tagging): a PR merged outside a ceremony (e.g.
   Dependabot's) leaves them, and the next ceremony versions them on its PR.

## Decisions

- **Versions ride the PR; tags are made on `main` after the merge.** A tag on a PR branch could
  point at a commit that never merges, so the ceremony versions without tags and this step tags.
  With merge commits (never squash or rebase) the version commits keep their hashes on `main`.
- **The tag is on the merge commit, not the version commit.** Its tree is what merged and what
  this run built and published. A fix committed on the PR after its version step (a red CI fixed
  before the merge) is in the tag (a git-tag consumer of a Python package gets it) and counts
  toward no further bump (`lastBump` counts from the tag).
- **Publish in the same job.** No workflow runs on a tag push, and GitHub starts none for a push
  of more than three tags at once anyway.
- **One run per ceremony, and none for a merge with nothing to release.** The path filter is safe
  because the release workflow is not a required check (a filtered required check would leave a
  PR unmergeable; `ci.yml` has none). `vibes-flow land` watches the run only when the PR changed a
  `CHANGELOG.md`, the same test the filter makes.
- **One run at a time.** `concurrency` on the workflow and ref, `cancel-in-progress: false`: a
  queued run replaced by a newer one is fine, since each run reads the repo's state, not the event.
- **Concurrent PRs that bump one package** conflict on its manifest and CHANGELOG. The second PR
  merges `main` in and versions again. That is rare with one hot branch per repo (ADR 0004,
  Consequences).

The workflow needs the App token first (`actions/create-github-app-token` with
`app-id: ${{ vars.RELEASE_APP_ID }}`, `private-key: ${{ secrets.RELEASE_APP_KEY }}`,
`permission-contents: write`, `permission-pull-requests: write`), passed to `actions/checkout` as
`token` (the tag pushes) and to this step as `GH_TOKEN` (the `gh` calls: releases, closing a
leftover version PR); `GITHUB_TOKEN` with `contents: read` and `packages: write` as
`YARN_NPM_AUTH_TOKEN` (publishing); a bot identity for the tags (the `GIT_AUTHOR_*`/`GIT_COMMITTER_*`
variables), `fetch-depth: 0`, and uv without a cache (`enable-cache: false`). The `ci-workflow`
rule flags a `release.yml` without the token, without the path filter, or saving a uv cache.
Whether the App is still needed now that there is no version PR (`GITHUB_TOKEN` can push tags) is
open: ADR 0004, Consequences.

## Tests (`tests/ci.test.ts`)

`decideCi` as a table with no git: untagged tags and publishes, pending bumps open nothing, a
leftover version PR is closed, a run by hand publishes again, the registry and github gates,
`main` only. Against a temp repo with a bare remote and the stub `gh` and `yarn` (`tests/bin/`):
bumps pending on `main` open no PR and push no branch; after a PR that versioned on its branch
(with a fix after the version step) merges, the version is tagged on the merge commit, nothing is
left pending, `release:destinations` runs and the tag reaches the remote; a rerun by hand makes
no second release; a leftover open version PR is closed; `--dry-run` touches nothing.
