# The CI contract

This document owns **the CI contract**: the exact command sequence a CI job runs, when it runs and
how much of it (lean CI), what every root script must guarantee in CI, caching, package auth, and
the GitHub Actions reference workflow. It exists so CI stays deterministic, follows one common
command sequence, and spends the shared Actions minutes only where a run can find something new.

- **Root scripts, focused commands, and package contracts:** read [commands.md](commands.md) when
  you need the standard root scripts or how workspaces plug into them.
- **Lockfiles and dependencies:** read [dependencies.md](dependencies.md) when updating locks or
  resolving dependency issues.
- **Private packages and GitHub Packages auth:** read [sharing.md](sharing.md) when configuring
  `YARN_NPM_AUTH_TOKEN` or publishing packages.
- **Commit hooks and versions:** read [hooks-and-versions.md](hooks-and-versions.md) when checking
  what commit hooks already cover.

## The CI command sequence

CI is opt-in: most repos push for backup only. A repo that runs it (e.g. `example-workbench`) runs exactly
these lines, in this order, and nothing else, so any CI script (GitHub Actions or another) is these
lines plus setting up Node and uv:

```sh
yarn install --immutable        # fails if yarn.lock would change (locks are never stale: dependencies.md)
.github/scripts/uv-sync-ci.sh   # uv sync --locked (fails if uv.lock is stale), minus GPU wheels and agent CLIs (below)
yarn fmt:check                  # format check, fixes nothing
yarn lint                       # linters, fixes nothing (vp lint also reports TS type errors)
yarn check                      # the gate: adds types (ty) and the repo rules
yarn test:ts --changed HEAD^1   # the fast tier's TS tests the PR reaches; `yarn test:ts` on a full run by hand
yarn test:py:changed --base HEAD^1  # the fast tier's Python tests the PR reaches; `yarn test:py` by hand
yarn test:slow                  # the slow tier; its tests skip what the runner lacks (test-doctor skill)
yarn build                      # only where the repo has a build
yarn test:e2e                   # only where an app has e2e tests; after the browser install
```

The test lines run only in a full run, and the build too unless `check` needs it first (below,
Lean CI).

A repo with e2e tests installs the browsers after the installs, one line per app: `yarn workspace
<app> exec playwright install --with-deps chromium`. E2E runs last: it is the slowest step, and each
app's Playwright `webServer` builds and serves the app itself.

`fmt:check` and `lint` run on their own first so a red job names what failed; `check` repeats them,
which costs seconds. A repo drops the lines it has no tool for (no Python: no `uv-sync-ci.sh`; no build:
no `build`) and adds none. Extra checks a repo has (e.g. a `check:workspaces` over each workspace's
own `check`) go inside its `check`, not as CI lines. The release workflow is not CI: it is the
publish skill's `vibes-publish ci`, and `release:destinations` is the one root script outside this
table that the contract allows (the registry step).

## What CI installs

A CPU runner gets the lock minus what only a GPU host or a reviewer rig uses. The template's
`.github/scripts/uv-sync-ci.sh` is the Python install line, copied as is:

- **No CUDA stack.** A lock may hold CUDA torch on purpose (GPU hosts sync from it), and with it
  `triton`, `nvidia-*` and `cuda-*`: about 2.4 GB of wheels a CPU runner never uses. The script
  syncs without them and installs the CPU wheel of the locked torch from the PyTorch CPU index.
  The workflow sets `UV_NO_SYNC: "1"` so `uv run` does not sync CUDA torch back in.
- **No agent CLIs.** A root `agents` dependency group (`rig-core[agents]`: the Claude and Codex
  SDKs and Codex's CLI binary, about 335 MB) is in `default-groups` for local syncs; the script
  leaves it out.

In `example-legacy` this took the uv cache from 2,992 MB to 762 MB and a cold install from 119 s
to 59 s (2026-12-10). With neither in the lock the script is a plain `uv sync --locked`.
`repo-doctor check` warns (`ci-workflow`) when the lock holds either and CI installs with a plain
`uv sync`.

## Lean CI

Every private repo on the standard draws on one pool of Actions minutes (GitHub Pro: 3,000 Linux
minutes a month, each job rounded up to the minute), so CI runs only where it can find something
new ([ADR 0004](../../../docs/decisions/0004-lean-ci-one-release-run.md); December 2026 spent two
thirds of a month's pool in six days, mostly on runs that re-proved a tree already proven).

- **On pull requests only.** `ci.yml` triggers on `pull_request` and `workflow_dispatch`, never on
  a push. `main` takes changes only by a merged PR that passed this gate, so a run on `main`
  repeats it. CI on `main` was a third of all minutes.
- **One release run per ceremony.** The ceremony versions on its PR (publish skill). `release.yml`
  triggers on a push to `main` that changes a `CHANGELOG.md` (`paths: ["**/CHANGELOG.md"]`), so
  a merge that versioned nothing starts no run. A path filter is safe there because `release.yml`
  is not a required check. Never put one on `ci.yml`: a required check that never starts leaves
  the PR unmergeable.
- **One CI run per ceremony.** The ceremony's commits (announce, versions, the done line) go out
  in one push, after the commit passes' own pushes (which start no CI while the branch has no PR).
- **A required check that always reports, full or light.** `check-test` always runs. Light
  runs the installs, `fmt:check`, `lint` and `check` (format, types, the repo rules that read docs)
  and skips the tests, when tests cannot tell the tree from one that passed:
  - the PR changes only notes and docs: its *code tree* (the merge commit's tree without
    `.devnotes/` but with the names of `.devnotes/tracks/`, `docs/` and the root's `*.md`) is the
    base's;
  - the code tree already passed a full run on this PR (a later notes-only push): the full run
    saves a marker in the Actions cache under the code tree's hash, and the next run finds it
    with `lookup-only` (a PR's caches are its own and `main`'s).
- **Only the tests the change reaches.** On a PR, `yarn test:ts --changed HEAD^1` (`HEAD^1` of
  the merge commit is the base): vitest follows its module graph from the changed files, across
  workspaces, so a change in one package runs that package's tests and its dependents' (measured
  in vibes-repo: a code-rules change ran 20 of 136 test files in 2.4 s; a skill edit runs none).
  A change to a file matching `test.forceRerunTriggers` runs them all: keep the manifests, the
  lockfile, `.node-version`, the tsconfigs and the Vite config there, and any fixture a test reads
  with `fs` rather than imports. Python is the same: `yarn test:py:changed --base HEAD^1`
  (`test-impacted run`, vibes-repo's `vibes-test-impacted`, pinned as a git source: CI needs
  the `VIBES_REPO_GIT_TOKEN` step in Shared tools below) follows
  pytest-impacted's import graph from the changed files across the uv workspace. A manifest, the
  lockfile or `.python-version` changed beyond a `version = "..."` line runs them all (the
  ceremony's version bumps do not); a file a test reads by path goes in the root's
  `impacted_map`. None reached is a pass for both. Owner (2026-12-06): "This should probably
  become part of our rig." `repo-doctor check` warns (`py-changed`) when a repo with Python
  tests in a uv workspace runs every one on a PR.
- **The whole suite runs in the ceremony's gate.** CI on a PR and the commit hooks both run only
  what the change reaches, so `yarn test` in `vibes-flow ceremony` is the one place every test
  runs for every landing; keep it full. CI runs everything on a run by hand
  (`workflow_dispatch`).
- **A timeout.** `timeout-minutes` on the job, a few times a full run (10). A stuck run or a source
  build (a Python pin ahead of its wheels: 25 minutes once, in `example-workbench`) fails fast instead of
  running for six hours.
- **No cache that lies.** The release job installs no Python packages, so it gives `setup-uv`
  `enable-cache: false`. Otherwise it saves an empty cache under the key CI restores, every CI run
  "hits" it, and CI never refills it. See also Caching, below.
- `repo-doctor check` (the `ci-workflow` rule) flags each of these: `pr-only`, `timeout`,
  `release-paths`, `uv-cache`.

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

The hooks (`packages/git-hooks`) format the staged files, then run `check` and the tests the
uncommitted work reaches (`test:changed`, or `test` in a repo without it) in parallel within their
time budget, and surface rather than block ([hooks-and-versions.md](hooks-and-versions.md)).
`check` already contains `fmt:check` and `lint`, so the hooks add no gate for them: a tree whose
hooks are green passes CI's `fmt:check`, `lint`, `check` and the tests the change reaches. CI adds only the installs,
`test:slow`, `build` and `test:e2e`, the parts too slow for a commit.

## Shared tools, links, and auth

A runner cannot resolve a `portal:` link to a local checkout: not vibes-repo's tools, not another
repo's package. A repo that runs CI keeps `main` free of links (cross-repo skill) and installs
`@heygrady/*` from GitHub Packages with `YARN_NPM_AUTH_TOKEN` set in the job's `env`
(`secrets.GITHUB_TOKEN` for its own packages; a `read:packages` token for another repo's private
ones; [sharing.md](sharing.md)). vibes-repo's tools reach such a repo only once they are published.

A **Python git source** from a private repo (`vibes-test-impacted` from vibes-repo, rig-core from
`example-models`) needs git to authenticate in the job: a repo secret `VIBES_REPO_GIT_TOKEN`, a
fine-grained token with Contents: read on every host repo the sources pin (gh-repo skill), and
this step before `uv sync`. `repo-doctor check` warns (`ci-workflow`, key `git-token`) when a
`ci.yml` installs a GitHub git source without it:

```yaml
- name: Private git access for uv
  run: git config --global url."https://x-access-token:${VIBES_REPO_GIT_TOKEN}@github.com/heygrady/".insteadOf "https://github.com/heygrady/"
  env:
    VIBES_REPO_GIT_TOKEN: ${{ secrets.VIBES_REPO_GIT_TOKEN }}
```

Links between repos are not root scripts: `yarn repo-doctor link <path>`, `pin <name>` and `links`
are the one verb set for both languages (`cross-repo` skill).

## Caching

Every run installs the same locked dependencies, so the downloads are cached. `yarn install
--immutable` and `uv sync --locked` check whatever a cache restores against the locks, so a stale
cache costs time, never correctness. Measured on one repo's CI (`example-workbench`, 2026-11-07):

| Cache                                                    | How                                                             | Saves                                                 |
| -------------------------------------------------------- | --------------------------------------------------------------- | ----------------------------------------------------- |
| Yarn's package archives (about 100 MB)                   | `setup-node` with `cache: yarn`                                 | the downloads; the big one                            |
| uv's wheels and its Python                               | `setup-uv` with `enable-cache: true` (keyed on `uv.lock`)       | the downloads                                         |
| the installed `node_modules` and `.yarn/install-state.gz` | `actions/cache`, keyed on `.node-version`, `.yarnrc.yml`, `yarn.lock` | Yarn's link step: about 5 s, minus about 4 s to restore |

**The caches are saved on `main`, and PRs only restore them.** A PR's Actions caches are visible
to that PR and to `main`, never to another PR, and lean CI never runs on `main`: so without help
every new PR starts cold (`example-legacy`: "yarn cache is not found" and no uv cache on every PR).
The template's `.github/workflows/cache-warm.yml` installs, and only installs, on each push to
`main`, which saves the caches there for every later PR. Its cache steps must match `ci.yml`'s
exactly (same actions and inputs), or the keys differ and nothing hits. `ci.yml`'s `setup-uv`
sets `save-cache: false` (a PR's own copy was 3 GB in `example-legacy`, took 97 s to upload, and filled the
repo's 10 GB cache cap) and both set `prune-cache: false` (the default prune drops the downloaded
wheels before the save, so they were downloaded again on every run). `repo-doctor check` warns
(`ci-workflow`, key `cache-warm`) when `ci.yml` is PR-only and no workflow warms the caches.

The `.venv` is not cached: uv builds it from its cache in well under a second. What is left after
caching is the work itself (e.g. a pytest suite that takes 7 s on 14 cores and 30-50 s on the
runner's 4): make the fast tier fast (test-doctor skill) rather than reach for more caches.

## GitHub Actions reference

The reference is vibes-repo's own `.github/workflows/ci.yml` (and `example-workbench`'s for a repo that
installs private packages from other repos). Its shape:

```yaml
name: CI
on:
  pull_request:
  workflow_dispatch:
permissions: { contents: read }
concurrency: { group: "${{ github.workflow }}-${{ github.ref }}", cancel-in-progress: true }
env:
  # read:packages classic token for another repo's private packages (gh-repo skill);
  # secrets.GITHUB_TOKEN when the repo installs only its own.
  YARN_NPM_AUTH_TOKEN: ${{ secrets.HEYGRADY_TOKEN }}
jobs:
  check-test: # main's required check: always runs, always reports
    runs-on: ubuntu-latest
    timeout-minutes: 10
    steps:
      - uses: actions/checkout@v7
        with: { fetch-depth: 0 } # HEAD^1 for --changed; tags for the pending-versions summary
      - name: Scope # full, or light when only notes and docs changed (Lean CI)
        id: scope
        run: |
          code_tree() {
            git ls-tree -r "$1" | awk -F'\t' '$2 !~ /^(\.devnotes\/|docs\/|[^\/]+\.md$)/'
            git ls-tree -r --name-only "$1" -- .devnotes/tracks
          }
          tree=$(code_tree HEAD | sha256sum | cut -c1-40)
          echo "tree=$tree" >> "$GITHUB_OUTPUT"
          mode=full
          if [ "$GITHUB_EVENT_NAME" = pull_request ] && [ "$tree" = "$(code_tree HEAD^1 | sha256sum | cut -c1-40)" ]; then mode=light; fi
          echo "mode=$mode" >> "$GITHUB_OUTPUT"
      - name: Code tree already passed
        id: passed
        if: steps.scope.outputs.mode == 'full' && github.event_name == 'pull_request'
        uses: actions/cache/restore@v6.1.0
        with:
          { path: "${{ runner.temp }}/passed", key: "passed-${{ steps.scope.outputs.tree }}", lookup-only: true }
      - name: Mode
        id: mode
        env:
          MODE: ${{ steps.passed.outputs.cache-hit == 'true' && 'light' || steps.scope.outputs.mode }}
        run: echo "mode=$MODE" >> "$GITHUB_OUTPUT"
      - uses: actions/setup-node@v7
        with: { node-version-file: .node-version, cache: yarn }
      - uses: astral-sh/setup-uv@v10.4.0
        with: { enable-cache: true, cache-dependency-glob: uv.lock }
      - uses: actions/cache@v6.1.0
        with:
          path: |
            node_modules
            */*/node_modules
            .yarn/install-state.gz
          key: node-modules-${{ runner.os }}-${{ hashFiles('.node-version', '.yarnrc.yml', 'yarn.lock') }}
      - name: Private git access for uv # only with a private Python git source (Shared tools)
        run: git config --global url."https://x-access-token:${VIBES_REPO_GIT_TOKEN}@github.com/heygrady/".insteadOf "https://github.com/heygrady/"
        env: { VIBES_REPO_GIT_TOKEN: "${{ secrets.VIBES_REPO_GIT_TOKEN }}" }
      - run: yarn install --immutable
      - run: uv sync --locked
      - run: yarn fmt:check
      - run: yarn lint
      - run: yarn check
      - name: Test
        if: steps.mode.outputs.mode == 'full'
        run: |
          if [ "$GITHUB_EVENT_NAME" = pull_request ]; then
            yarn test:ts --changed HEAD^1
            yarn test:py:changed --base HEAD^1
          else
            yarn test:ts
            yarn test:py
          fi
      - run: yarn build
        if: steps.mode.outputs.mode == 'full'
      # where a repo has them: test:slow; the browser install and test:e2e (if: full)
      - run: yarn vibes-publish status --markdown >> "$GITHUB_STEP_SUMMARY"
      - run: touch "$RUNNER_TEMP/passed"
        if: steps.mode.outputs.mode == 'full' && github.event_name == 'pull_request'
      - uses: actions/cache/save@v6.1.0
        if: steps.mode.outputs.mode == 'full' && github.event_name == 'pull_request'
        with: { path: "${{ runner.temp }}/passed", key: "passed-${{ steps.scope.outputs.tree }}" }
```

The release workflow is the publish skill's (`vibes-publish ci`): `on: push: branches: [main],
paths: ["**/CHANGELOG.md"]` and `workflow_dispatch`, with `setup-uv`'s `enable-cache: false`, on
the workflow's own `GITHUB_TOKEN` (`GH_TOKEN: ${{ secrets.GITHUB_TOKEN }}`; job `permissions:
contents: write` for the tags and Releases, `packages: write` for publishing, `pull-requests:
write` to close a leftover version PR). No GitHub App token: it was only for the version PR's CI
(gh-repo skill, The release token).

- **No Corepack, when `yarnPath` is committed.** The repo commits its Yarn release (`yarnPath` in
  `.yarnrc.yml`), so the runner's `yarn` hands off to it and needs no `corepack enable`. A repo with
  `packageManager: yarn@4` and no committed `yarnPath` needs `corepack enable` before
  `actions/setup-node` with `cache: yarn`, or setup-node dies on the runner's global Yarn 1.22 (e.g.
  `example-legacy`'s first PR).
- **Pin actions to a release** (`@v7`, `@v10.3.3`) at least a week old, as the dependency age gate
  does for packages.
- `*/*/node_modules` covers workspaces that keep their own (`installConfig.hoistingLimits`).

A repo with a Deno-exception package (WebGPU) adds `- uses: denoland/setup-deno@v2` after the
installs, for that package's `test` script; nothing else in CI calls Deno.
