# The CI contract

This document owns **the CI contract**: the exact command sequence a CI job runs, what every root
script must guarantee in CI, caching, package auth, and the GitHub Actions reference workflow. It
exists so CI stays deterministic and follows one common command sequence.

- **Root scripts, focused commands, and package contracts:** read [commands.md](commands.md) when
  you need the standard root scripts or how workspaces plug into them.
- **Lockfiles and dependencies:** read [dependencies.md](dependencies.md) when updating locks or
  resolving dependency issues.
- **Private packages and GitHub Packages auth:** read [sharing.md](sharing.md) when configuring
  `YARN_NPM_AUTH_TOKEN` or publishing packages.
- **Commit hooks and versions:** read [hooks-and-versions.md](hooks-and-versions.md) when checking
  what commit hooks already cover.

## The CI command sequence

CI is opt-in: most repos push for backup only. A repo that runs it (e.g. stock-vibes) runs exactly
these lines, in this order, and nothing else, so any CI script (GitHub Actions or another) is these
lines plus setting up Node and uv:

```sh
yarn install --immutable   # fails if yarn.lock would change (locks are never stale: dependencies.md)
uv sync --locked           # fails if uv.lock is stale; --frozen would skip that check
yarn fmt:check             # format check, fixes nothing
yarn lint                  # linters, fixes nothing (vp lint also reports TS type errors)
yarn check                 # the gate: adds types (ty) and the repo rules
yarn test                  # the fast tier
yarn test:slow             # the slow tier; its tests skip what the runner lacks (test-doctor skill)
yarn build                 # only where the repo has a build
yarn test:e2e              # only where an app has e2e tests; after the browser install
```

A repo with e2e tests installs the browsers after the installs, one line per app: `yarn workspace
<app> exec playwright install --with-deps chromium`. E2E runs last: it is the slowest step, and each
app's Playwright `webServer` builds and serves the app itself.

`fmt:check` and `lint` run on their own first so a red job names what failed; `check` repeats them,
which costs seconds. A repo drops the lines it has no tool for (no Python: no `uv sync`; no build:
no `build`) and adds none. Extra checks a repo has (e.g. a `check:workspaces` over each workspace's
own `check`) go inside its `check`, not as CI lines. The release workflow is not CI: it is the
publish skill's `vibes-publish ci`, and `release:destinations` is the one root script outside this
table that the contract allows (the registry step).

## Guarantees for root scripts in CI

Every root script, in CI:

- exits non-zero on any failure, and zero otherwise (`test:slow:py`'s `test $? -eq 5` turns pytest's
  "no tests collected" into a pass);
- asks nothing: no prompts, no confirmations, no `--interactive`;
- starts no watcher or long-lived server: `vp test` runs once when `CI` is set or there is no
  terminal; `test:e2e`'s server is started and stopped by Playwright on its own port; `dev` is never
  part of CI;
- writes nothing outside the repo or `.local/`, apart from the package managers' own caches (Yarn's,
  uv's), and changes no tracked file: no lockfile, no formatting.

## Commit hooks vs CI

The hooks (`packages/git-hooks`) format the staged files, then run `check` and `test` in parallel
within their time budget, and surface rather than block ([hooks-and-versions.md](hooks-and-versions.md)).
`check` already contains `fmt:check` and `lint`, so the hooks add no gate for them: a tree whose
hooks are green passes CI's `fmt:check`, `lint`, `check` and `test`. CI adds only the installs,
`test:slow`, `build` and `test:e2e`, the parts too slow for a commit.

## Shared tools, links, and auth

A runner cannot resolve a `portal:` link to a local checkout: not vibes-repo's tools, not another
repo's package. A repo that runs CI keeps `main` free of links (cross-repo skill) and installs
`@heygrady/*` from GitHub Packages with `YARN_NPM_AUTH_TOKEN` set in the job's `env`
(`secrets.GITHUB_TOKEN` for its own packages; a `read:packages` token for another repo's private
ones; [sharing.md](sharing.md)). vibes-repo's tools reach such a repo only once they are published.

Links between repos are not root scripts: `yarn repo-doctor link <path>`, `pin <name>` and `links`
are the one verb set for both languages (`cross-repo` skill).

## Caching

Every run installs the same locked dependencies, so the downloads are cached. `yarn install
--immutable` and `uv sync --locked` check whatever a cache restores against the locks, so a stale
cache costs time, never correctness. Measured on one repo's CI (stock-vibes, 2026-11-07):

| Cache                                                    | How                                                             | Saves                                                 |
| -------------------------------------------------------- | --------------------------------------------------------------- | ----------------------------------------------------- |
| Yarn's package archives (about 100 MB)                   | `setup-node` with `cache: yarn`                                 | the downloads; the big one                            |
| uv's wheels and its Python                               | `setup-uv` with `enable-cache: true` (keyed on `uv.lock`)       | the downloads                                         |
| the installed `node_modules` and `.yarn/install-state.gz` | `actions/cache`, keyed on `.node-version`, `.yarnrc.yml`, `yarn.lock` | Yarn's link step: about 5 s, minus about 4 s to restore |

The `.venv` is not cached: uv builds it from its cache in well under a second. What is left after
caching is the work itself (e.g. a pytest suite that takes 7 s on 14 cores and 30-50 s on the
runner's 4): make the fast tier fast (test-doctor skill) rather than reach for more caches.

## GitHub Actions reference

A GitHub Actions job, as a reference (e.g. stock-vibes' `ci.yml`):

```yaml
name: CI
on:
  pull_request:
  push: { branches: [main] }
permissions: { contents: read }
concurrency: { group: "${{ github.workflow }}-${{ github.ref }}", cancel-in-progress: true }
env:
  # read:packages classic token for another repo's private packages (gh-repo skill);
  # secrets.GITHUB_TOKEN when the repo installs only its own.
  YARN_NPM_AUTH_TOKEN: ${{ secrets.HEYGRADY_TOKEN }}
jobs:
  ci:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-node@v7
        with: { node-version-file: .node-version, cache: yarn }
      - uses: astral-sh/setup-uv@v10.3.3
        with: { enable-cache: true }
      - uses: actions/cache@v6.1.0
        with:
          path: |
            node_modules
            */*/node_modules
            .yarn/install-state.gz
          key: node-modules-${{ runner.os }}-${{ hashFiles('.node-version', '.yarnrc.yml', 'yarn.lock') }}
      - run: yarn install --immutable
      - run: uv sync --locked
      - run: yarn fmt:check
      - run: yarn lint
      - run: yarn check
      - run: yarn test
      - run: yarn test:slow
      - run: yarn build
      - run: yarn workspace @scope/site exec playwright install --with-deps chromium
      - run: yarn test:e2e
```

- **No Corepack, when `yarnPath` is committed.** The repo commits its Yarn release (`yarnPath` in
  `.yarnrc.yml`), so the runner's `yarn` hands off to it and needs no `corepack enable`. A repo with
  `packageManager: yarn@4` and no committed `yarnPath` needs `corepack enable` before
  `actions/setup-node` with `cache: yarn`, or setup-node dies on the runner's global Yarn 1.22 (e.g.
  tecmo's first PR).
- **Pin actions to a release** (`@v7`, `@v10.3.3`) at least a week old, as the dependency age gate
  does for packages.
- `*/*/node_modules` covers workspaces that keep their own (`installConfig.hoistingLimits`).

A repo with a Deno-exception package (WebGPU) adds `- uses: denoland/setup-deno@v2` after the
installs, for that package's `test` script; nothing else in CI calls Deno.
