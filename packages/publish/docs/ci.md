# The release on `main` (`vibes-publish ci`, `src/ci.ts`, `src/ci-facts.ts`)

GitHub mode (`vibes.json` `publish.prs`). Owner (2026-11-09): normal PR workflow; when the PR is
ready `gh` merges it; CI on `main` opens a version PR; `gh` merges that; the branch is finished on
an up-to-date `main`. "The exact same as a local agent babysitting the ceremony but all of it in
code." This step is CI's half; `vibes-flow land` (flow `docs/run.md`) is the local half.

Nothing about versions rides the feature PR but its commits: this step versions `main` from git
history ([history.md](history.md)); the PR body shows the pending plan (`vibes-publish status`).

## What one run does

The release workflow (vibes-repo's `.github/workflows/release.yml`) runs `yarn vibes-publish ci`
on every push to `main` and by hand (`workflow_dispatch`). It reads, then decides (`decideCi`,
pure), then acts, each step printing `run (...)` or `no-op: <reason>`:

1. **Facts.** `releaseFacts` (the github and registry gates, the build script), the versions with
   no `<folder>@<version>` tag (`untaggedVersions`: a merged version PR left these), the pending
   plan (`planVersions`: git history on `main`, and any override files), and the open version PR
   (`gh pr list --head chore/version-packages --state open`).
2. **tag:** each untagged version is tagged on the commit that set it (the `chore(version)`
   commit, reachable through the version PR's merge commit), as `tagUntagged` does.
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
   `CHANGELOG.md`). The workflow's `GITHUB_TOKEN` with `contents: write` is enough.
6. **version PR:** with bumps pending: `git switch -C chore/version-packages` from `main`,
   `applyVersions(..., { tag: false })` (one `chore(version): <folder>@<version>` commit per
   package, the dependents cascade, uv.lock, no tags), `git push -f`, then `gh pr create` (title
   `chore(version): version packages`, the plan as the body) or `gh pr edit` on the open one.
   Nothing pending and one open: `gh pr close --delete-branch`. The tree goes back to `main`.

Both halves can run in one go (a feature merged right behind the version PR): tag and publish
what merged, then open the next version PR from the rest.

## Decisions

- **Tags are made on `main` after the merge, not carried by the version PR.** CI rewrites the
  version branch from `main` on every push (force-push), so a tag on one of its commits could
  point at a commit that never merges. With merge commits (never squash or rebase) the version
  commits keep their hashes on `main`, so the tags land where the old local flow put them.
- **Publish in the same job.** Tags pushed with the workflow's `GITHUB_TOKEN` start no workflow,
  and GitHub starts none for a push of more than three tags at once anyway; the old tag-push
  trigger is gone.
- **No required status check on `main`.** The workflow's token opens the version PR, so its CI
  never runs; a required check would block it for good (gh-repo skill). The bumps are
  deterministic; the owner's `gh` merges the PR, and that merge (a user push) runs this step
  again, which tags and publishes.
- **One run at a time.** `concurrency` on the workflow and ref, `cancel-in-progress: false`: a
  queued run replaced by a newer one is fine, since each run reads the repo's state, not the event.

The workflow needs `contents: write`, `pull-requests: write` and `packages: write`, `GH_TOKEN` and
`YARN_NPM_AUTH_TOKEN` set to `GITHUB_TOKEN`, a bot identity for the commits and tags (the
`GIT_AUTHOR_*`/`GIT_COMMITTER_*` variables), `fetch-depth: 0`, and uv for the Python members'
`uv lock`. The repo allows Actions to create PRs (`repo-doctor gh`, the `actions PRs` row).

## Tests (`tests/ci.test.ts`)

`decideCi` as a table with no git: untagged tags and publishes, pending opens or updates, nothing
pending closes an open PR, a run by hand publishes again, the registry and github gates, `main`
only. Against a temp repo with a bare remote and the stub `gh` and `yarn` (`tests/bin/`): pending
bumps rewrite the version branch on the remote and open its PR while `main` and the tags are
untouched; an open PR is edited, not duplicated; after the version PR's merge the version commit
is tagged, `release:destinations` runs and the tag reaches the remote; a lone open PR is closed;
`--dry-run` touches nothing.
