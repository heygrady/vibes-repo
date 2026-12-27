# 0007: Configurable publish CI modes (`auto` and `pr-version`), native topological publishing, and standalone `@heygrady/publish`

- Status: decided (heygrady, 2026-12-27); amends [0004](0004-lean-ci-one-release-run.md)
- Date: 2026-12-27
- Ticket: `261227-workflow-publish-ci-modes` ([project 11](../../.devnotes/projects/11-publish-alignment/README.md))

## Context

Aligning publishing across `vibes-repo`, `neat-js`, and `hexagonoids` surfaced three domain gaps in
ADR 0004's setup:

1. `publish.prs: true` conflated "merges via PR" with "versions locally on the PR branch". Solo and
   hobby repos (`hexagonoids`, `neat-js`) want zero-ceremony publish-on-merge to `main` (working
   with squash, rebase, or merge commits), whereas strict PR-only repos with zero ruleset bypasses
   (`vibes-repo`, `example-workbench`) need ADR 0004's `pr-version` mode.
2. `@heygrady/publish` delegated publishing to a hand-copied `release:destinations` script (missing
   `-t` topological ordering) and lacked packed-artifact verification (`neat-js`'s
   `check-package-exports.mjs` and CLI `bin` smoke checks).
3. Generic publishing was entangled with `@heygrady/flow`'s multi-agent hot-branch ceremony.

Owner (2026-12-27): chose Option C (`publish.ciMode`: `"auto"` | `"pr-version"`), native
topological publishing as default, one combined `[skip ci]` release commit in `auto` mode, and
standalone `@heygrady/publish` adoption. Also settled registry policy: **"NEVER directly to npmjs.
We publish to github."** `vibes-*` packages are meant to become public on GitHub Packages once the
`vibes-repo` public-readiness review finishes (`261227-standards-vibes-packages-public-readiness`);
personal hobby repos (`neat-js`, `hexagonoids`) may consume them as private GitHub Packages in the
meantime.

## Decision

- **`publish.ciMode` in `vibes.json` (`"pr-version"` | `"auto"`):**
  - `"pr-version"` (default, preserves ADR 0004): PR versions locally; `release.yml` filters on
    `paths: ["**/CHANGELOG.md"]`, tags the merge commit, verifies, publishes, pushes tags, and
    creates GitHub Releases without pushing commits to `main`.
  - `"auto"`: `release.yml` runs on `push: [main]` with no `paths` filter; `vibes-publish ci`
    versions pending conventional commits (and `.changeset/*.md` overrides) in **one**
    `chore(release): publish N package(s) [skip ci]` commit, builds, runs `vibes-publish verify`,
    publishes in topological order, tags, pushes `HEAD` and tags to `main`, and creates GitHub
    Releases.
- **Native topological publishing (GitHub Packages):** When `publish.strategy === "registry"`,
  `@heygrady/publish` runs `yarn workspaces foreach -Apt --no-private npm publish --tolerate-republish`
  directly targeting GitHub Packages (`https://npm.pkg.github.com`; never npmjs.com directly). A
  root `release:destinations` script is now an optional override hook, not a requirement.
- **Packed-artifact verification (`vibes-publish verify`):** Runs automatically after `yarn build`
  before publishing (and standalone in CI), checking manifest parity, isolated unpacked
  dependencies, runtime ESM imports (respecting `vibes.verify.skipRuntime` in `package.json`),
  `tsc --noEmit` under `bundler` and `nodenext`, and CLI `bin` `--help` smoke checks.
- **Standalone contract:** `@heygrady/publish` (including `vibes-publish check-commit` for
  `commit-msg` hooks) requires no `@heygrady/flow` or `.devnotes/` ceremony.

## Consequences

- `neat-js` and `hexagonoids` can retire Beachball, Changesets, and `@commitlint/*` in favor of one
  tool (`@heygrady/publish` in `ciMode: "auto"`).
- `vibes-repo` and `example-workbench` stay on `ciMode: "pr-version"` with zero breaking changes.
- `repo-doctor`'s `ci-workflow` rule validates each mode's actual trigger and permission invariants.
