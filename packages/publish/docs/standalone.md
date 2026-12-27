# Standalone adoption (`@heygrady/publish` without `@heygrady/flow`)

`@heygrady/publish` owns versioning from conventional commits (with optional `.changeset/*.md`
overrides), packed-artifact verification, topological registry publishing, tagging, and GitHub
Releases. It has **no runtime dependency** on `@heygrady/flow`, `.devnotes/` ceremony lines, or a
shared hot PR branch.

Any Yarn 4 monorepo can adopt it standalone:

## 1. Minimal `vibes.json`

```json
{
  "$schema": "./node_modules/@heygrady/vibes-config/vibes.schema.json",
  "kind": "library",
  "visibility": "public",
  "publish": {
    "strategy": "registry",
    "ciMode": "auto",
    "prs": true,
    "destinations": ["tags", "github-packages"]
  },
  "environments": {
    "local": {},
    "ci": { "runners": ["hooks", "github-actions"] }
  }
}
```

All publishing targets **GitHub Packages** (`https://npm.pkg.github.com`), never npmjs.com
directly (ADR 0007).

## 2. Commit-message hook (replaces `@commitlint/*`)

In `.vite-hooks/commit-msg`:

```sh
[ -n "$CI" ] && exit 0
yarn vibes-publish check-commit "$1"
```

This validates Conventional Commits 1.0 headers and workspace folder scopes with the exact parser
`vibes-publish` uses to compute bumps.

## 3. Release workflow (`.github/workflows/release.yml`, `ciMode: "auto"`)

```yaml
name: Release

on:
  push:
    branches: [main]
  workflow_dispatch:

concurrency:
  group: ${{ github.workflow }}-${{ github.ref }}
  cancel-in-progress: false

permissions:
  contents: write
  packages: write

env:
  VP_GIT_HOOKS: "0"
  # If yarn install reads cross-org private GitHub Packages, set a read:packages PAT here
  # and override YARN_NPM_AUTH_TOKEN with GITHUB_TOKEN on the publish step below.
  YARN_NPM_AUTH_TOKEN: ${{ secrets.GITHUB_TOKEN }}
  GIT_AUTHOR_NAME: github-actions[bot]
  GIT_AUTHOR_EMAIL: 41898282+github-actions[bot]@users.noreply.github.com
  GIT_COMMITTER_NAME: github-actions[bot]
  GIT_COMMITTER_EMAIL: 41898282+github-actions[bot]@users.noreply.github.com

jobs:
  release:
    runs-on: ubuntu-latest
    timeout-minutes: 15
    steps:
      - uses: actions/checkout@v7
        with:
          fetch-depth: 0
      - uses: actions/setup-node@v7
        with:
          node-version-file: .node-version
          cache: yarn
      - run: yarn install --immutable
      - run: yarn vibes-publish ci
        env:
          GH_TOKEN: ${{ secrets.GITHUB_TOKEN }}
          YARN_NPM_AUTH_TOKEN: ${{ secrets.GITHUB_TOKEN }}
```

## 4. What happens on merge to `main`

1. If no package has bumping commits (or `.changeset/*.md` overrides), `vibes-publish ci` exits as a
   fast no-op.
2. Otherwise it bumps manifests and `CHANGELOG.md` files in one `chore(release): publish N
   package(s) [skip ci]` commit, builds (`yarn build`), runs `vibes-publish verify` (manifest
   parity, `yarn pack`, isolated deps, runtime import, `tsc` under `bundler` & `nodenext`, CLI bin
   `--help`), publishes in topological order (`yarn workspaces foreach -Apt --no-private npm publish
   --tolerate-republish`), pushes `HEAD` and `<folder>@<version>` tags, and creates GitHub Releases.
3. Hand-written `.changeset/*.md` files remain supported for `1.0.0` promotions or custom release
   notes.
