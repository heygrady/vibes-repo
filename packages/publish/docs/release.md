# The release step and GitHub mode (`src/release.ts`, `src/release-facts.ts`, `src/tags.ts`)

Owner's words (2026-11-06): **version** updates all package versions automatically; **release**
ensures the packages and apps are at their destination; **publish** (the skill) does both, as
part of branch finishing. "We only push or require push if we're integrating with a remote."

## `vibes-publish release [--push | --no-push]`

Three stages, one per environment (owner, 2026-11-07); what each is for, and the table of
preconditions, is the publish skill's (The stages). This is how the code does it.

1. **Facts first** (`releaseFacts`), read once: the branch; the github gate (`publish.remote`
   `none` opts out; the remote must exist in git; `--push`/`--no-push`, else `publish.push`,
   default true with a `vibes.json` and no push without one); `.github/workflows`; CI
   (`GITHUB_ACTIONS`, `CI`, or `VIBES_ENV=ci`); the registry gate (needs the github stage,
   `strategy: "registry"` and a `release:destinations` script); the root `build` script; `apps`
   with a host other than `none`. `releaseFacts` only gathers (git, `vibes.json`, `package.json`,
   the workflows folder); `decideFacts` makes the decisions, pure, and `tests/release-facts.test.ts`
   checks them as a table with no git.
2. **local**: refuses a tree with uncommitted changes; `yarn build` if there is a root `build`;
   on a branch (not via a PR) `git switch main` and `git merge --no-ff <branch>`; tags every
   version with no `<folder>@<version>` tag, on the commit that set it (0.0.0 never), whatever
   set it: the version step, a hand edit, or an earlier run that stopped (a version without its
   tag is a release left undone; a caller skipping the version step still gets these tags); with no
   github stage, deletes the merged branch.
3. **github**: on `main`, `git push <remote> HEAD --follow-tags`; `gh run list --commit <sha>`
   (polled, 12 times 5 s) then `gh run watch <id> --exit-status` for each run, unless in CI or
   without workflows; `yarn release:destinations` when the registry gate is met; `git pull
   --ff-only <remote> main` (not in CI); deletes the merged branch. From a branch with
   `publish.prs`: `git push -u`, `gh pr view` or `gh pr create --fill`, `gh pr checks --watch`
   (with workflows), `gh pr merge --merge`, switch to `main`, pull `--ff-only`, `git branch -d`, `git push origin --delete`, a `git ls-remote --heads` check that origin no longer has it, `git fetch --prune` (the merge and clean-up are `mergePullRequest` and `deleteMergedBranch` in `src/merge.ts`, exported for `vibes-flow finish`), then `tagUntagged` for version commits that rode in the PR, a push of exactly those tags, and `yarn release:destinations` unless a workflow has a `tags:` trigger. Before pushing, the local stage refuses a PR branch holding a root `resolutions` `portal:`/`link:` or a uv `path` source that leaves the repo (`src/links-guard.ts`).
4. **web host**: prints `run` (CI deploys the listed apps) or why it is a no-op; it runs nothing.

**Brand steps** (`src/brand-release.ts`): before anything runs, `release` (and
`releaseAfterMerge`) loads the brands `vibes.json` declares through repo-doctor's `loadBrands`,
and refuses when one did not load (not installed, built for a newer brand API...), since its steps
would be a silent skip. Each stage that runs ends by asking each brand's `release(pkg, stage)`
about every versioned package that records one of the brand's kinds (`local`, `github`,
`web-host`), and prints `  <brand>/<step> <folder>: run (...)` or `: no-op: <reason>`. A step
that throws stops the release like a built-in one. The contract: pkg-doctor `docs/brands.md`.

Every stage and step prints `run (...)` or `no-op: <reason>`. A failing command (a red `gh run
watch`, a refused merge) stops the release with its message; what already ran stays.

Tests (`tests/release.test.ts`): temp repos with a bare repo as the remote and a stub `gh` on
`PATH`; nothing real is pushed or released. They hold the no-upstream run, the refusal of a
dirty tree, local branch finishing, the opt-out, the push gate, the main path (push, CI wait,
resync, web host), a red CI run, CI not waiting on itself, and the PR path.
`tests/brand-release.test.ts` holds a brand's step running in its stage, its explicit no-op,
and the refusal when a declared brand is not installed.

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
      - uses: changesets/action@v2
        with:
          version-script: yarn vibes-publish version --no-commit
          publish-script: yarn vibes-publish release --push
          commit-message: "chore(version): version packages"
          pr-title: "chore(version): version packages"
        env:
          GITHUB_TOKEN: "${{ secrets.GITHUB_TOKEN }}"
          YARN_NPM_AUTH_TOKEN: "${{ secrets.GITHUB_TOKEN }}" # GitHub Packages, both ways
```

The action's v2 renamed its inputs (`version` to `version-script`, `publish` to
`publish-script`, `commit` to `commit-message`, `title` to `pr-title`; checked against
v2.1.2's `action.yml`). The job needs `permissions: contents: write, pull-requests: write,
packages: write`. stock-vibes is the first repo to run it.

With changesets in `.changeset/`, the action opens or updates the "version packages" PR with our
version step's result. When that PR merges, there are none left, so it runs the release step:
tags, destinations, push of the tags.
