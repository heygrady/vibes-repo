# 02 - Release versioning: commits to change files to version numbers

Research for the owner (2026-11-06). Question: the owner remembers a tool that reads conventional
commits and writes beachball or changeset files with code only. Find it, and propose the same idea
for football-scans' hot-branch workflow so packages get version numbers and a release history.

## What I found

Two near-identical scripts, one per release tool. Both are code only (no LLM), written as Claude
skills, and both run as the "finish the branch" step before merging a PR.

| Repo | Path | Tool | Last commit |
| --- | --- | --- | --- |
| tone-studio | `~/projects/tone-studio/.claude/skills/release-workflow/scripts/generate-changesets.js` (273 lines) | changesets (`@changesets/write`) | 2026-06-30 |
| neat-js | `~/projects/neat-js/.claude/skills/neat-publish/scripts/generate-change-files.js` | beachball (`yarn beachball change --no-commit`) | 2026-08-03 |

Closest match: **tone-studio `generate-changesets.js`** (changesets is what the owner wants for the
GitHub mode). The neat-js one is the same file with the writer swapped. Other repos with a
`.changeset/` or `change/` directory: stock-vibes (config only, no generator; last commits
`chore(release): add changesets config`), blog, hexagonoids, oni-build-hub (not inspected deeply,
no generator found). Searched `~/projects/**` for `beachball|changeset` outside `node_modules`,
`.git`, `dist`, `.archive`.

Surrounding pieces in tone-studio (`.claude/skills/release-workflow/`): `SKILL.md` (phases: status,
PR, add changesets, merge and release), `scripts/check-status.js`, `scripts/merge-and-release.js`
(476 lines, drives `gh` to merge, watch the "Version Packages" PR and the publish run),
`references/changesets.md`. Config: `tone-studio/.changeset/config.json`
(`access: restricted`, `baseBranch: main`, `commit: false`).

### How the script works

1. Refuses to run on `main`. Takes `git merge-base HEAD origin/main`, then
   `git log <base>..HEAD --format=%s`.
2. Parses each subject with `conventional-commits-parser`, header regex
   `^(\w+)(?:\(([^)]+)\))?(!)?\s*:\s*(.+)$` giving type, scope, breaking (`!`), subject.
3. Valid scopes come from the root `package.json` `workspaces` globs: each workspace's `name`
   minus a fixed `@heygrady/` prefix. Unknown scope is skipped with a warning.
4. Bump map: `feat` minor; `fix`, `perf`, `refactor` patch; `docs style test build ci chore`
   none; `!` major. Unscoped and non-conventional commits are skipped. Per package, the highest
   bump wins (patch < minor < major) and the subjects are the summary, one per line.
5. Writes one file per package (changesets: `@changesets/write`, random-word name; beachball: one
   JSON per package in `change/<pkg>/`), `git add`, commits `chore: add changeset`, pushes.
   `--dry-run` prints only.
6. It does not read the commit body, so `BREAKING CHANGE:` footers are missed (only `!` counts).

Formats: changeset = `.changeset/<words>.md` with frontmatter `"@scope/pkg": minor` then the
summary. Beachball = JSON `{type, comment, packageName, email, dependentChangeType}`.

## Why it does not fit football-scans as is

- It is branch-relative (merge-base with main). We commit on `main`; there is no merge base.
- It writes and commits files on its own and pushes. Our commit pass is Haiku and many agents
  commit concurrently; a script that commits mid-flight races them.
- It assumes `package.json` names. We have Python workspaces (`pyproject.toml`) and scope = folder.
- Per-commit change files are noise when the commit log already holds the same information.

## Proposal

Keep the idea (conventional commit to bump per package, code only), move the anchor from "branch
point" to "last release of that package", and derive changes on demand instead of storing them.

### 1. What counts since the last release

Per package: commits on `main` after that package's last release tag `<folder>@<version>`
(e.g. `block-store@0.3.0`), touching or scoped to that package. No tag yet: from the first commit
(first release is the baseline, see below). Query:
`git log <tag>..HEAD --format=%H%x1f%s%x1f%b%x1e` (body included so `BREAKING CHANGE:` works),
excluding commits whose subject starts `chore(release)`.

Package match is by scope (primary, same as tone-studio) and the commit pass already scopes by
workspace folder. Optional safety net: also count a commit whose changed paths are all inside one
package folder if the scope is missing (`git show --name-only`).

### 2. Mapping (0.x rules)

| Commit | Bump at >=1.0.0 | Bump at 0.x |
| --- | --- | --- |
| `feat` | minor | minor |
| `fix`, `perf` | patch | patch |
| `refactor` | none (tone-studio: patch) | none |
| `!` or `BREAKING CHANGE:` | major | minor (0.x breaks go to the minor) |
| `docs test chore style build ci` | none | none |

Highest bump wins. The first-ever release of a package is a chosen version (default `0.1.0`), not
computed. Going to 1.0.0 is a manual `--as 1.0.0`, never automatic. A package with only "none"
commits gets no release.

### 3. Change files: skip them locally

Locally the commits are the change record, so no `.changeset/*.md` is needed and nothing is written
at the commit pass (this keeps the Haiku pass unchanged and race free). The release command
computes the same table in memory and writes the CHANGELOG entry directly.

For GitHub mode (opt-in repos), reuse the tone-studio script nearly verbatim as a `--changesets`
output: write the same `.changeset/*.md` files, since `changesets` CI then versions and publishes.
So one parser, two sinks: `changelog` (local) and `changeset` (GitHub). Changeset files are only
generated at the PR finish step there, as in tone-studio.

### 4. The release step (local)

Command: `yarn release <package|--all> [--dry-run] [--as <version>]`. Dry run is the default
output of `pkg-doctor version` (plan only: package, current, commits, next).

Files changed per released package, in one commit:

- TS: `packages/<p>/package.json` `version`.
- Python: `packages/<p>/pyproject.toml` `[project] version = "..."` (regex edit of that one line;
  a package with `dynamic = ["version"]` is flagged, not edited).
- `packages/<p>/CHANGELOG.md`: new section at the top, `## 0.3.0 - 2026-11-06`, grouped
  Breaking / Features / Fixes, each line `- subject (shortsha)`.
- `uv.lock` (see Python below) when a Python member changed.

Commit: `chore(release): block-store@0.3.0` (several packages: one commit per package, so tags
point at one package each). Body lists the commit range. Trailer `Committed-by:` as usual.
Tag (annotated, local): `block-store@0.3.0` on that commit. Push tags with
`git push origin main --follow-tags` (still backup only).

Workspace dependents: all are 0.0.0 and private, and `workspace:*` ranges need no edit, so there is
no dependent bump cascade (changesets' `updateInternalDependencies` is moot here). Revisit at
publish time.

### 5. Staying safe with many agents on `main`

- Release is a repo job: log `- REPO JOB: release <pkg>` and wait for the owning track to be quiet,
  as the AGENTS.md rule already says. It touches only that package's folder plus `uv.lock`.
- Run the commit pass first so the tree is clean; refuse to run on a dirty tree for the target
  package's folder (`git status --porcelain -- packages/<p>`).
- Compute from commits (immutable), not from files other agents may be editing, so a concurrent
  commit simply lands in the next release. The release commit is staged with explicit pathspecs
  (`git add packages/<p> uv.lock`), never `-A`.
- Idempotent: if the tag exists or the next version equals the current, do nothing.
- Never rewrite history; a bad release is fixed by a new patch release.

### 6. Python and uv.lock

Edit `version` in `pyproject.toml`, then `uv lock` (workspace members appear in `uv.lock` with
their version, so the lock changes; only that member's `version = "..."` line). Run `uv lock
--offline` first, fall back to online. Commit the lock inside the release commit. Hatchling picks
the version up from `pyproject.toml` at build; for a src-layout `__version__`, prefer
`importlib.metadata.version()` over a second copy. Yarn side: the lockfile stores workspace
versions too, so run `yarn install --mode=skip-build` after the edit if `yarn.lock` shows the
workspace entry change (it does for `workspace:` resolution lines in Yarn 4).

### 7. pkg-doctor vs skill

- `pkg-doctor version` (read only, deterministic): parse commits, print the plan per package, flag
  unscoped or unknown-scope commits and `dynamic` versions. Easy to also add a check that tags
  match manifests (version in file == latest tag).
- `pkg-doctor release <pkg>` (writes): steps 4 and 6 above. Same code path, `--changesets` sink
  for GitHub mode.
- A `release` skill (ceremony, short): when to release, the repo-job logging, the order (commit
  pass, release, push with tags), and the "block-types model vNext" case below. The skill calls the
  tool; no logic in prose.

### 8. Example: block-types

First release: `pkg-doctor release block-types --as 0.1.0` creates the baseline tag
`block-types@0.1.0` and a CHANGELOG with one line "initial release". Later "model vNext" work
lands as `feat(block-types): ...` commits; the next `pkg-doctor version` shows `0.1.0 -> 0.2.0`; the
release commit and tag `block-types@0.2.0` are the history. Consumers (ocr, tecmo) can pin to the
tag or the version.

### 9. GitHub mode hand-off

Opt-in repos get `.changeset/config.json` (as in tone-studio) and the tone-studio flow:
`pkg-doctor release --changesets` writes the files at PR time, changesets CI opens "Version
Packages" and publishes (registry for packages, platform deploy for apps). The commit parser and
the scope table are shared; only the sink and who bumps differ. Local mode never needs the
`changeset` CLI.

## Reuse vs change

Reuse as is: `conventional-commits-parser` and its header regex, the bump table shape, the
"highest bump wins" merge, workspace-derived scope validation, `--dry-run`, and the changeset file
writer (`@changesets/write`) for the GitHub sink.

Change: anchor (last tag, not merge-base); read bodies for `BREAKING CHANGE`; scope validation from
both `package.json` and `pyproject.toml` workspaces with scope = folder name (drop the
`@heygrady/` prefix assumption); 0.x rules; no auto commit or push in the generator; add CHANGELOG
and manifest writers; tag creation; uv lock handling; port to the repo's tool language (pkg-doctor
is Python? confirm) or keep a small Node script.

## Open questions for the owner

1. Local first release version: `0.1.0` baseline for everything now at 0.0.0, or only packages the
   first time they ship something consumable?
2. Is `refactor` a patch (tone-studio) or no release (proposed)?
3. Tags per package (`block-store@0.3.0`) are local and pushed with `--follow-tags`: fine, or no
   tags at all and rely on the release commit subject?
4. One release commit per package, or one commit for a batch release? (Per package keeps tags clean.)
5. Should an unscoped commit that only touched one package folder count (path fallback), or is the
   commit pass's scope discipline enough?
6. Should `pkg-doctor` stay the home for this (language of the tool?), or a separate `release` tool?
7. In GitHub mode, do apps also get version tags, or only deploy by commit?

## Recommended answers (2026-11-06, proceed on these unless the owner says otherwise)

1. A package stays 0.0.0 until it first ships something consumable; its first release is 0.1.0, chosen.
2. `refactor` is no release (no behavior change by definition).
3. Tags: yes, `<folder>@<version>`, annotated, pushed with `--follow-tags` where the repo backs up.
4. One release commit per package: it keeps commits atomic by package, like every other commit.
5. Path fallback: yes, an unscoped commit touching one package counts for it, and the plan says so.
6. pkg-doctor is TypeScript: `pkg-doctor version` (plan) and `pkg-doctor release <pkg>` (write) live there.
7. Apps deploy by commit; no version tags until an app needs them.

## Decided and built (2026-11-06, later)

Owner: "We don't want to be in the business of package versioning. Changesets is perfect for that
as it generates all of it. We just need to adopt a policy on top of our conventional commits. ...
use breaking as the major ... automate it so that the changesets file updates itself with each
commit using the conventional commits package versioning scheme that used to work with lerna mono
repos ... Let's mix oldschool lerna conventional commit autoversioning and changesets." On 0.1.0:
"For now, maybe." "We want to borrow the spirit more than the implementation."

Owner, vocabulary: **version** = update all package versions automatically; **release** = ensure
packages and apps are at their destination; **publish** = the skill that does both, part of
branch finishing ("the v9 corpus is ready to release or the vNext block-type model is
released"). Tags `<folder>@<version>`, yes. "We only push or require push if we're integrating
with a remote." Local-only "should work the same", with much less ceremony.

This supersedes section 3 above (no change files locally) and the `pkg-doctor version/release`
home (section 7): changesets **are** kept locally, by the post-commit hook, and the code is its own
package.

Built: `packages/publish` (`vibes-publish`; docs in `packages/publish/docs/`), the `publish`
skill, a Versions section in `toolchain`, publish in the work loop's finish and GitHub mode.

- **Policy:** feat minor; fix, perf, revert patch; `!` or `BREAKING CHANGE:` major, minor below
  1.0.0 (lerna's pre-major rule); docs, refactor, test, chore, style, build, ci none. 0.0.0 goes to
  0.1.0 first; 1.0.0 only by a hand-written changeset. A commit counts for every package folder it
  touches (lerna), not by scope.
- **Kept changesets:** `.changeset/<folder>.md` (node, a plain changeset) and
  `.changeset/python/<folder>.md` (uv; changesets reads only the top level, so a plain
  `changeset version` never trips on it). Rewritten from git: the bumping commits since the last
  version (tag `<folder>@<version>`, else the commit that changed the version's value, else the
  start).
- **Trigger:** post-commit (git-hooks calls `changesetPass` from `@heygrady/publish`, an optional
  peer), a follow-up `chore(<folder>): update changeset` commit with `--only`. 12 ms when the
  commit does not bump; ~80 ms per package when it does. Why not commit-msg or folding into the
  format commit: `packages/publish/docs/hook.md`.
- **Version step:** `vibes-publish version`: recomputes kept changesets from git, applies
  hand-written ones, writes manifest version, CHANGELOG (conventional-changelog groups), uv.lock,
  removes used files, one `chore(version): <folder>@<version>` commit and annotated tag per
  package. Refuses over uncommitted files or an existing tag. `--no-commit` for CI.
- **Release step:** `vibes-publish release [--push]`: tags untagged versions, runs the root
  `release:destinations` script if any, pushes only with `--push`.
- **GitHub mode:** `changesets/action` with `version: yarn vibes-publish version --no-commit`,
  `publish: yarn vibes-publish release --push` (workflow in `packages/publish/docs/release.md`).

Adopted in vibes-repo and football-scans (`.changeset/config.json`, kept changesets written
for the history so far). Not run: the version step, in either repo.

Prior art, second search: `/Volumes/Archive/projects/repo-utils`, `stockbots` and
`archive/neat-abandoned` (changesets + commitlint + husky, `changesets/action` release.yml,
`"version": "changeset version && yarn install"`; no generator). No lerna `--conventional-commits`
setup outside a vendored `Babylon.js` clone. The tone-studio and neat-js generators above remain
the only commit-to-changeset code; we kept their parser shape and bump table.
