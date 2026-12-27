# Project 11: Align Publishing Across `vibes-repo`, `neat-js`, and `hexagonoids`

**Question:** How do we port the strongest parts of `hexagonoids`'s and `neat-js`'s publishing rigs
into `vibes-repo`, fix the hidden/shadow domains and broken metaphors in `@heygrady/publish` and
`@heygrady/flow`, and standardize all three repos on `vibes-repo`'s publishing tools?

**Status:** planned (2026-12-27). Owner decided Option C (configurable `publish.ciMode` supporting
both true auto-version-and-publish on merge to `main` and ADR 0004's version-on-PR mode) and asked
for a domain review before rollout.

## Background

Three active repos currently run three different publishing rigs:

| Repo | Versioning | Release trigger | Pre-publish verification | Registry auth |
| --- | --- | --- | --- | --- |
| `hexagonoids` | `@changesets/cli` + `changesets/action@v2.2.0` + `commitlint` | Merge to `main` -> Version PR -> merge publishes | `yarn build`, `manypkg check` | Split: `NEAT_EVOLUTION_TOKEN` (install) vs `GITHUB_TOKEN` (publish) |
| `neat-js` | `beachball` + custom `generate-change-files.js` + `commitlint` | Manual `workflow_dispatch` on `main` (ADR 0007) | `scripts/check-package-exports.mjs` (packs tarballs, isolated dep store, runtime import, `tsc` under `bundler` & `nodenext`, smoke run) | `GITHUB_TOKEN` (deps from npmjs) |
| `vibes-repo` | `@heygrady/publish` (`vibes-publish`): git history (path-based conventional commits) + `.changeset/*.md` overrides | Local `vibes-flow ceremony` versions on PR -> merge triggers `release.yml` (`paths: ["**/CHANGELOG.md"]`) | `yarn build`, `pkg-doctor` (no packed-tarball / `dist/` smoke test) | Single `GITHUB_TOKEN` |

`vibes-publish` already achieves the owner's core goal of marrying conventional-commit automatic
versioning with changeset-style hand-written overrides (ADR 0003), with path-based commit
attribution, `0.x` breaking-change semantics, transitive `workspace:` dependent patch cascades, and
post-publish tagging. However, comparing it against `hexagonoids`, `neat-js`, and widely adopted
git release workflows surfaced six domain and tooling gaps that must be fixed before rolling it out.

## Domain Review: Hidden Domains, Shadow Domains, and Broken Metaphors

Reviewed against `code-organization/references/hidden-and-shadow-domains.md`:

1. **Hidden domain — Release orchestration engulfed inside multi-agent hot-branch ceremony (`@heygrady/flow` vs `@heygrady/publish`).**
   `vibes-repo` and `stock-vibes` were the first customers, so shared-tree multi-agent coordination
   (`BRANCH OPEN` / `RELEASE CEREMONY` / `HOLD` / `working` log lines, `.git/vibes-flow-lock.json`,
   whole-tree commit passes) swallowed the generic publishing lifecycle. Standalone repos
   (`hexagonoids`, `neat-js`, external OSS repos) need `@heygrady/publish` (and optionally
   `@heygrady/git-hooks`) with zero coupling to `vibes-flow` or `.devnotes` ceremony.
2. **Broken metaphor — `publish.prs: true` conflates "how PRs merge" with "where versioning runs".**
   In `vibes.schema.json`, `publish.prs` is a single boolean (whose description still references
   ADR 0001's retired Version PR) that silently locks a repo into one topology: local versioning on
   the PR branch, merge commits only, `paths: ["**/CHANGELOG.md"]` trigger, and no CI pushes to
   `main`. Whether a repo merges via PRs is orthogonal to **where versioning runs**:
   - `ciMode: "auto"` — merge any PR (squash, rebase, or merge commit) to `main`; `vibes-publish ci`
     on `push: [main]` computes bumps from git history, writes versions/changelogs/lockfiles,
     verifies packed artifacts, builds, publishes in topological order, tags, creates GitHub
     Releases, and pushes version commit + tags to `main` (with `[skip ci]`). Ideal for solo/hobby
     repos and standard `semantic-release`-style workflows.
   - `ciMode: "pr-version"` — ADR 0004 mode for strict "no bypass actors on `main`" repos:
     versioning runs on the PR branch (`vibes-publish version --no-tag`), `release.yml` triggers on
     `**/CHANGELOG.md`, tags the merge commit, and publishes without pushing commits to `main`.
3. **Shadow domain — Published artifact verification (pack & consumer-contract gate).**
   Workspace tests import `src/*.ts`, while consumers install packed tarballs via `publishConfig`
   (`dist/*.js`). With no owner for verifying the packed artifact, `vibes-repo` shipped a broken
   `repo-doctor@0.11.0` CLI bin (`docs/field-notes.md`, 2026-11-09), while `neat-js` built an
   ad-hoc `scripts/check-package-exports.mjs`. This belongs in `vibes-repo` as a first-class
   command reusable in both PR CI and pre-publish.
4. **Shadow domain — Registry distribution & topology (currently hidden in a copied root script).**
   `vibes-publish` delegates publishing to a hand-copied root `release:destinations` script
   (`yarn workspaces foreach -A --no-private npm publish --tolerate-republish`) that is missing `-t`
   (`--topological`), hardcodes no provenance/OIDC support for npmjs.com, assumes `access:
   "restricted"` on GitHub Packages, and breaks when a repo needs split install-vs-publish tokens
   (like `hexagonoids` reading `@neat-evolution/*` with `NEAT_EVOLUTION_TOKEN` and publishing
   `@heygrady/*` with `GITHUB_TOKEN`).
5. **Ecosystem adapter gap — `node` adapter missing `lockfile` refresh (`yarn.lock`).**
   `packages/publish/src/ecosystems/uv.ts` refreshes `uv.lock` on version bumps; `node.ts` has no
   `lockfile` hook at all, so `yarn.lock` can drift after version bumps.
6. **Residual migration debt — stale Version-PR and kept-changeset ghosts.**
   `vibes.schema.json` still describes ADR 0001's Version PR; `vibes-publish` still carries
   `VERSION_BRANCH`, `closeVersionPr()`, `vibes-publish changeset`, `isKept()`, and
   `LEGACY_PYTHON_DIR`. Clean up stale descriptions now and plan retirement of obsolete shims.

## Decisions

- **Owner (2026-12-27):** Adopt **Option C** (`publish.ciMode`: `"auto"` | `"pr-version"`). "Maybe
  option C is the best... I have always used option A but Option B was where we landed after trying
  to get the earlier versions of vibes-repo released."
- **Owner (2026-12-27):** "NEVER directly to npmjs. We publish to github." All packages publish to
  GitHub Packages (`https://npm.pkg.github.com`).
- **Owner (2026-12-27):** `vibes-*` packages are meant to become public on GitHub Packages once the
  `vibes-repo` public-readiness review finishes
  ([261227-standards-vibes-packages-public-readiness](../../tickets/open/261227-standards-vibes-packages-public-readiness.md)).
  Personal hobby repos (`neat-js`, `hexagonoids`) can consume them as private personal packages in
  the meantime.

## Ticket Sequence

Build in order so each layer rests on a clean contract:

1. ~~[261227-standards-publish-node-lockfile-refresh](../../tickets/closed/261227-standards-publish-node-lockfile-refresh.md)~~ — Cancelled after verification: Yarn 4 records `version: 0.0.0-use.local` for `workspace:` entries, so `yarn.lock` does not change on workspace version bumps (`packages/publish/docs/version.md` was already right).
2. [261227-standards-packed-artifact-verification](../../tickets/closed/261227-standards-packed-artifact-verification.md) — **Done (2026-12-27):** `vibes-publish verify` (`verify-manifest.ts`, `verify.ts`, wired into `ci.ts` before publish, verified on `vibes-repo`: 8 packages, 9 exports, 6 bins).
3. [261227-workflow-publish-topological-and-auth](../../tickets/closed/261227-workflow-publish-topological-and-auth.md) — **Done (2026-12-27):** native topological `yarn workspaces foreach -Apt --no-private npm publish --tolerate-republish` (`publish-registry.ts`), `publish.provenance` / `id-token: write`, split install/publish auth docs.
4. [261227-workflow-publish-ci-modes](../../tickets/closed/261227-workflow-publish-ci-modes.md) — **Done (2026-12-27):** `publish.ciMode` (`"auto"` | `"pr-version"`) in `vibes-config`, `vibes-publish`, `repo-doctor`, and ADR 0007.
5. [261227-standards-publish-standalone-contract](../../tickets/closed/261227-standards-publish-standalone-contract.md) — **Done (2026-12-27):** `vibes-publish check-commit`, `docs/standalone.md`, and updated `skills/publish/SKILL.md`.
6. [261227-adoption-neat-js-and-hexagonoids-publish](../../tickets/open/261227-adoption-neat-js-and-hexagonoids-publish.md) — Ready to roll out once PR #321 merges and publishes `@heygrady/vibes-config`, `@heygrady/publish`, `@heygrady/repo-doctor`, `@heygrady/flow`, and `@heygrady/vibes-repo-skills`.
7. [261227-standards-vibes-packages-public-readiness](../../tickets/open/261227-standards-vibes-packages-public-readiness.md) — Complete the `vibes-repo` public-readiness review (and decouple `@heygrady/publish` from `@heygrady/repo-doctor`) so `vibes-*` packages become public on GitHub Packages.
8. [261227-workflow-ceremony-ci-modes-and-stale-state](../../tickets/closed/261227-workflow-ceremony-ci-modes-and-stale-state.md) — **Done (2026-12-27):** `ciMode: "manual"`, `vibes-flow ceremony` skipping PR versioning in `auto`/`manual`, and stale ceremony-record auto-clear when PR is merged/closed.
9. [261227-standards-publish-ecosystem-verify-publish-cargo](../../tickets/closed/261227-standards-publish-ecosystem-verify-publish-cargo.md) — **Done (2026-12-27):** `Ecosystem.verify` across Node, Python (`uv build`), and Rust (`cargo.ts` adapter + `docs/ecosystems.md`).
10. [261227-workflow-app-deploy-contract](../../tickets/closed/261227-workflow-app-deploy-contract.md) — **Done (2026-12-27):** `apps.<dir>.deployMode` (`git-integrated` | `ci-deployed`) + `deployScript` in `vibes-config`, `deploy.ts` wired into `ci.ts`, and `docs/apps.md`.

## Companion Projects

- `neat-js`: `.devnotes/projects/02-publish-alignment/README.md`
- `hexagonoids`: `.devnotes/projects/06-publish-alignment/README.md`
