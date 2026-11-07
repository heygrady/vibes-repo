# The release step and GitHub mode (`src/release.ts`)

Owner's words (2026-11-06): **version** updates all package versions automatically; **release**
ensures the packages and apps are at their destination; **publish** (the skill) does both, as
part of branch finishing. "We only push or require push if we're integrating with a remote."

## `vibes-publish release [--push | --no-push]`

1. Tags every package whose current version has no `<folder>@<version>` tag, on the commit that
   set that version (0.0.0 is never tagged). After a local version step there is nothing to do;
   after a merged "Version Packages" PR this is what tags it.
2. Runs the root `release:destinations` script when the repo has one: its registries and app
   platforms (a deploy; for TS packages other repos use, GitHub Packages:
   `yarn build && yarn workspaces foreach -A --no-private npm publish --tolerate-republish`).
   Locally there is usually none, and the version commit and tags are the release. A Python
   package other repos use needs no destination: they pin a git source to its tag (toolchain
   skill, `references/sharing.md`).
3. Pushes, `git push <remote> HEAD --follow-tags`, when the repo's `vibes.json` says
   `publish.push: true` (football-scans backs up `main`; vibes-repo has no remote), to
   `publish.remote` (default `origin`). `--push` or `--no-push` overrides it for one run
   (`releaseOptions`). No `vibes.json`: no push without `--push`.

## GitHub mode (opt-in repos)

Same commands, the changesets action around them. On a branch the post-commit hook keeps the
changesets as it does on `main`; the version and release happen on `main` after the PR lands:

```yaml
name: Publish
on: { push: { branches: [main] } }
concurrency: ${{ github.workflow }}-${{ github.ref }}
jobs:
  publish:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with: { fetch-depth: 0 } # tags and history: the last version is found from them
      - uses: actions/setup-node@v4
        with: { node-version-file: .node-version }
      - uses: astral-sh/setup-uv@v6 # only for uv members (uv lock)
      - run: yarn
      - run: yarn vibes-publish changeset # catches up if a hook was skipped
      - uses: changesets/action@v1
        with:
          version: yarn vibes-publish version --no-commit
          publish: yarn vibes-publish release --push
          commit: "chore(version): version packages"
          title: "chore(version): version packages"
        env: { GITHUB_TOKEN: "${{ secrets.GITHUB_TOKEN }}" }
```

With changesets in `.changeset/`, the action opens or updates the "version packages" PR with our
version step's result. When that PR merges, there are none left, so it runs the release step:
tags, destinations, push of the tags.
