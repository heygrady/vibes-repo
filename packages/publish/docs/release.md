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
   `publish.prs` (GitHub mode): `git push -u`, `gh pr view` or `gh pr create --fill`, and it
   stops: `merge: no-op`. It never merges its own PR: `vibes-flow land` waits for its CI and
   merges it, and CI on `main` versions, tags and publishes ([ci.md](ci.md)). Before pushing, the
   local stage refuses a PR branch holding a root `resolutions` `portal:`/`link:` or a uv `path`
   source that leaves the repo (`src/links-guard.ts`).
   `releaseAfterMerge` is the tail of a ceremony outside GitHub mode (versioned on the branch,
   merged by `vibes-flow finish`): `tagUntagged` for the version commits that rode in, a push of
   exactly those tags, and `yarn release:destinations` unless a workflow has a `tags:` trigger.
   The merge and clean-up are `mergePullRequest` and `deleteMergedBranch` in `src/merge.ts`,
   exported for `vibes-flow finish`.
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
resync, web host), a red CI run, CI not waiting on itself, the PR path stopping at the PR (never
a merge), and `releaseAfterMerge` pushing the tags that rode in.
`tests/brand-release.test.ts` holds a brand's step running in its stage, its explicit no-op,
and the refusal when a declared brand is not installed.

## GitHub mode (opt-in repos)

CI on `main` versions into a version PR and publishes when it merges: `vibes-publish ci`, run by
the release workflow ([ci.md](ci.md)); `vibes-flow land` merges the feature PR and the version PR
locally with the owner's `gh`. Nothing versions on a branch.

A repo may instead run `changesets/action` around these commands (stock-vibes did first): its
`version-script` is `yarn vibes-publish version --no-commit`, its `publish-script`
`yarn vibes-publish release --push`, with `fetch-depth: 0`, uv for uv members, and the action's
v2 input names (`version-script`, `publish-script`, `commit-message`, `pr-title`; checked against
v2.1.2's `action.yml`). Its version PR's branch is `changeset-release/main`, which
`vibes-flow land` also finds. The job needs `contents: write`, `pull-requests: write` and
`packages: write`.
