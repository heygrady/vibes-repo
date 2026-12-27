# 0004: Lean CI: versions on the PR, one release run per ceremony, CI on PRs only

- Status: decided (heygrady, 2026-12-06); supersedes the version-PR half of
  [0001](0001-release-in-ci.md)
- Date: 2026-12-06
- Ticket: `261206-workflow-lean-ci-one-release`

## Context

GitHub Actions minutes are one pool (GitHub Pro: 3,000 Linux minutes a month) shared by every
private repo on the standard. December 1-6 used 2,024 of them, and almost none of that bought
anything. A run tally over the same days (`gh run list`, wall minutes, each job billed rounded
up to the minute):

| Repo        | CI on PRs | CI on the version PR | CI on `main` | Release on `main` |
| ----------- | --------- | -------------------- | ------------ | ----------------- |
| vibes-repo  | 63 (32)   | 34 (12)              | 71 (28)      | 28 (28)           |
| example-workbench | 97 (40)   | 35 (9)               | 91 (24)      | 30 (27)           |
| example-models    | 51 (27)   | 11 (9)               | 51 (27)      | 27 (27)           |

Under [0001](0001-release-in-ci.md) one ceremony costs: CI on the feature PR, often twice (the
done line, pushed after the PR opened, started a second run and cancelled the first); CI on
`main` after the merge; a release run that opens the version PR; CI on the version PR; CI on
`main` again after it merges; and a second release run that tags and publishes. About 12 billed
minutes in vibes-repo, of which only the first run tested anything new. Owner (2026-12-06), on
two release runs per ceremony: "This seems like a design flaw in our current setup. Worth
fixing." And on CI as a whole: "we're burning a lot of CI minutes for no real benefit ... We
need vibes-repo to set a good example and serve as a solid base so all of our repos are enjoying
a low-friction, efficient and scalable github CI workflow that isn't going to burn through our
monthly quota on useless waste, like fully rechecking main after a branch merges." No
self-hosted runner and no bigger plan: fix the design.

What 0001 wanted is kept. All of the ceremony happens in code ("the exact same as a local agent
babysitting the ceremony but all of it in code"), `main` takes changes only by merged PR, and
tags are made on `main` after the merge, never on a branch that might not merge.

## Decision

- **The ceremony versions on its PR.** In GitHub mode `vibes-flow ceremony` runs the version step
  after the gate, as it already did outside GitHub mode, but without tags: one
  `chore(version): <folder>@<version>` commit per bump rides the PR. There is no version PR.
  `vibes-publish ci` no longer opens one. It closes one left open from before, and leaves bumps
  pending on `main` (a PR merged outside a ceremony, e.g. Dependabot's) for the next ceremony.
- **One release run per ceremony, and only when there is something to release.** `release.yml`
  runs on a push to `main` that changes a `CHANGELOG.md` (the version step writes one per bump):
  it tags each untagged version, builds, publishes and makes the GitHub Releases. A merge that
  versioned nothing starts no run, and `vibes-flow land` watches the run only when the PR changed
  a `CHANGELOG.md`.
- **The tag goes on the merge commit** of the PR that set the version (`landedAt` in publish's
  `ci.ts`), not on the version commit. Its tree is what merged and what that run published, so a
  fix committed on the PR after its version step is in the tag (a git-tag consumer of a Python
  package gets it too) and counts toward no further bump.
- **One CI run per ceremony.** The ceremony's `pr` step commits the done line before its one
  push, so the PR's CI runs on its final head. A PR not open yet has no number, so the line says
  `(by PR)`.
- **CI runs on pull requests only** (`pull_request`, `workflow_dispatch`), never again on `main`.
  `check-test` always reports, full or light. Light (installs, fmt:check, lint, check; no tests)
  covers a PR whose code tree is the base's (notes and docs only) and a push whose code tree
  already passed a full run on the PR. On a PR, the TypeScript tests are only those the change
  reaches (`vp test run --changed HEAD^1`, vitest's module graph; a manifest, lockfile or config
  change runs them all). A run by hand is full.
- **Waste guards in `repo-doctor check`** (`ci-workflow` rule): CI on a push (`pr-only`), no
  `timeout-minutes` (`timeout`), a release that runs on every push (`release-paths`), a release
  job that saves a uv cache (`uv-cache`).

## Consequences

- A ceremony in vibes-repo goes from about 12 billed minutes to about 3: one PR run (often
  light, and running fewer tests) and one release run when something was versioned. Ceremonies
  are faster too: no wait for the version PR's CI and a second release run.
- The PR shows the exact versions it sets (the body lists them; the diff has the CHANGELOG
  sections), as the local flow always did.
- Two PRs that bump the same package and are open at the same time conflict on its manifest and
  CHANGELOG. The second one then needs `main` merged in and its version step run again. With two
  humans and one hot branch per repo this is rare. If it gets common, revisit.
- Nothing runs the whole test suite in CI on its own. The suite runs in full locally: in the
  ceremony's gate (`yarn check`, `yarn test`). (Amended 2026-12-06: the commit hooks now run only
  the tests the uncommitted work reaches, `test:changed`, so the ceremony's gate is the one place
  every test runs for every landing; see the Python consequence below.) CI proves the change on a
  clean runner from the lockfiles: the installs, the build, the check, and the tests the change
  can reach. A test that reads files outside its import graph (a fixture read with `fs`) is
  missed by `--changed` unless the file matches a `forceRerunTriggers` glob. Name such paths
  there. `workflow_dispatch` runs everything.
- ~~Python's tests still run in full on a full run. Picking Python tests by package (the uv
  workspace's member graph) is the next lever for repos with heavy Python suites (a data workbench's
  backtest tests); it is a follow-up, not part of this decision.~~
  **Amended 2026-12-06 (ticket `261206-workflow-python-tests-by-package`):** Python's tests are cut the same way.
  On a PR, CI runs `yarn test:py:changed --base HEAD^1` (`test-impacted`, vibes-repo's
  `packages/test-impacted`: pytest-impacted's import graph over the uv workspace, piloted in
  `example-workbench`); a run by hand runs them all. The commit hooks run `test:changed` (both languages,
  the uncommitted work), and a change neither tool can scope (a lockfile, a config, no history)
  runs everything. The ceremony's gate stays full: it is now the one place the whole suite runs
  per change. Owner (2026-12-06): "This should probably become part of our rig." and "We would
  likely want this for any precommit hooks or local steps that run tests. Skipping stuff that
  hasn't changed is a huge savings most of the time." `repo-doctor check` warns (`py-changed`)
  when a repo with a uv workspace runs every Python test on a PR.
- The release App's token was needed so the version PR's CI would run. Without a version PR it
  only pushes the tags and makes the Releases, which `GITHUB_TOKEN` with `contents: write` may be
  able to do. Dropping the App would mean one fewer secret per repo, but it is a credentials
  change, so it waits for the owner.
  **Decided 2026-12-06: the App goes.** Owner: "If that's the better setup. That's fine."
  `release.yml` runs on `GITHUB_TOKEN` (`contents: write` for the tags and Releases,
  `packages: write` for publishing, `pull-requests: write` to close a leftover version PR). Checked
  first in vibes-repo: the only ruleset ("main by PR only") targets the default branch, with no
  bypass actors and no tag rules; no workflow runs on a tag or a `release` event, so a tag pushed
  by `GITHUB_TOKEN` (which starts no workflow) misses nothing. `repo-doctor` now requires
  `check-test` in GitHub mode without the App (it keyed on the App only for a version PR), and the
  `ci-workflow` rule (`app-token`) flags a `release.yml` that still mints it. Other repos move at
  their upgrade round; the `RELEASE_APP_ID` variable, `RELEASE_APP_KEY` secret and the App are
  deleted by the owner after that (ticket `261206-workflow-release-app-still-needed`).
