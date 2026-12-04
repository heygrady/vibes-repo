# Git Practices Review and Alignment Plan (`vibes-repo`, `vibes-model`, `vibes-package`)

Evidence-backed review of our git, branching, commit, changeset, release, and cross-CLI worker
practices against the four stated goals and mainstream industry practice.

---

## Inventory Verification (`git-inventory.md`)

All claims relied on below were verified directly against `~/projects/vibes-repo`,
`~/projects/vibes-model`, and `~/projects/vibes-package`. `git-inventory.md` is broadly accurate on
file paths and commands, but missed four structural gaps and misquoted one seam:

1. **Missed — `vibes-flow ceremony` has no local-only (no-GitHub) path:** `git-inventory.md:91`
   describes the `!github` branch of `ceremony.ts` as "Outside GitHub mode", implying it handles
   local-only repos. In code, `ceremony.ts:174,190-194,200-208,229` still calls `prStep` (pushes to
   `origin`, runs `gh pr create`), `waitForChecks`, `finish` (`mergePullRequest`), and `git push -q
   origin HEAD --follow-tags`. That `!github` branch is the legacy *in-branch versioning with GitHub
   PRs* path, not local-only mode. Only `vibes-publish release` (`publish/src/release.ts:78-83`)
   actually merges locally without GitHub.
2. **Missed — no GitHub Releases are created anywhere:** `git-inventory.md:113-120` covers tags and
   GitHub Packages, but omits that `vibes-publish ci` (`publish/src/ci.ts:95-110`) never calls
   `gh release create` (verified: zero matches for `gh release` across `vibes-repo/packages/` and
   `vibes-repo/skills/`).
3. **Missed — `@changesets/cli` is not installed anywhere, and `post-commit` changeset commits are
   redundant with `planVersions`:** `git-inventory.md:105-107` treats `.changeset/` as active
   Changesets integration. In reality, none of the three repos depend on `@changesets/*`, and
   `publish/src/version.ts:27-32` recomputes kept changesets from git anyway—making the
   `post-commit` `chore(<folder>): update changeset` commits pure history noise (visible in
   `vibes-package` and `vibes-model` `git log`, roughly doubling commit count on feature branches).
4. **Missed — cross-CLI worker commit mechanics and multi-repo blindspot:** `git-inventory.md:58`
   only cites `claude-worker.settings.json` and `relay-agent.claude.md`. It omits the three-vendor
   sandbox matrix (`agy-worker.settings.json`, `codex-worker.config.toml`,
   `claude-worker.settings.json`), Codex/agy driver relays (`relay-agent.codex.toml`,
   `references/other-drivers.md:25-40`), the `commit: requested` text sentinel, and the fact that
   the relay snapshots and commits only in the driver's repo root even when a worker edits a
   connected repo (`references/sandbox.md:69-79`).
5. **Minor misquote (Seam #2):** `git-inventory.md:148` quotes `gh-repo/SKILL.md:171-173` as saying
   a GitHub-mode repo "also requires the CI check." The actual line says *"In a GitHub-mode repo
   **that versions in-branch** it also requires the CI check"*. It is still stale doc drift—because
   `repo-doctor gh protect --apply` unconditionally removes `required_status_checks`
   (`repo-doctor/docs/gh.md:80-83`)—just narrower than quoted.

---

## Where We Stand

### Goal 1: Local git practices and release branches without GitHub / PRs

- **On spec:**
  - Feature-branch hot branch (`<type>/<slug>`) as universal baseline, with `main` moving only by
    merge (`skills/work-loop/references/hot-branch.md:13-22`).
  - `vibes-publish release` cleanly separates **local**, **github**, and **web host** stages with
    explicit `run` / `no-op: <reason>` output (`packages/publish/src/release.ts:60-97,208-260`,
    `packages/publish/src/release-facts.ts:70-84`), and supports `publish.remote: "none"` to opt out
    of GitHub while doing local `git merge --no-ff`, tagging, and branch cleanup (`release.ts:78-96`).
  - `vibes-hooks` `pre-push` guards `main` locally (`packages/git-hooks/src/pre-push.ts:13-48`), and
    `vibes-flow commit --apply` respects `publish.remote === "none"` and `publish.push === false`
    (`packages/flow/src/features/commit/plan.ts:111-119`).
- **Off spec:**
  - `vibes-flow branch` (`packages/flow/src/features/branch/open.ts:43-46`) unconditionally runs
    `git fetch -q origin`, cuts from `origin/main`, and runs `git push -q -u origin <name>`. It
    fails completely in a local-only repo (`publish.remote: "none"` or no `origin`).
  - `vibes-flow ceremony` (`packages/flow/src/features/ceremony/ceremony.ts:174-230`) has no
    local-only path: when `publish.prs !== true`, it still opens a GitHub PR (`pr-step.ts:20-38`),
    waits for GitHub checks (`ceremony.ts:190-194`), merges via `gh` (`finish.ts:57`), and pushes to
    `origin` (`ceremony.ts:229`).
  - `vibes-flow` hardcodes `"origin"` across 11 files (`open.ts`, `to-main.ts`, `done-commit.ts`,
    `pr-step.ts`, `plan.ts`, `ceremony.ts`, `pr.ts`, `stale.ts`, `land-pr.ts`, `finish.ts`,
    `land.ts`), ignoring `vibes.json` `publish.remote` (unlike `publish/src/release-facts.ts:101`).
  - `vibes-flow finish` (`packages/flow/src/commands/finish.ts:32`) does not check
    `inLinkedWorktree` before calling `finish()`, unlike `ceremony.ts:70`, hitting a raw
    `git switch main` failure in linked worktrees.
  - Doc drift: `skills/agents-doctor/references/template.md:10-12` still shows
    `git push origin main --follow-tags` for backup-only repos, contradicting `hot-branch.md:14-17`
    and `vibes-hooks` `pre-push`. `vibes-package/AGENTS.md:5-9,40-41,100-101,144` still claims no
    remote, no CI, and `main` as hot branch despite having `origin`, `ci.yml`, `release.yml`, and
    `publish.prs: true`.

### Goal 2: Full GitHub CI release automation (Packages, tags, Actions, releases)

- **On spec:**
  - All three repos have `ci.yml` (`pull_request` + `push` to `main`) and `release.yml` (`push` to
    `main` + `workflow_dispatch`, `fetch-depth: 0`, `concurrency` with `cancel-in-progress: false`,
    least-privilege permissions).
  - `vibes-publish ci` (`packages/publish/src/ci.ts:66-178`) deterministically handles both halves
    of the release cycle on `main`: (a) when a version PR merges, tags `<folder>@<version>` on the
    version commits, runs `yarn build` + `yarn release:destinations` (GitHub Packages), pushes tags
    after publish, and runs brand steps; (b) when changesets are pending, rewrites
    `chore/version-packages` and opens/updates/closes the version PR.
  - `vibes-flow land` (`packages/flow/src/features/land/land-pr.ts:109-246`) automates the full
    end-to-end landing loop (wait CI -> commit done line -> merge feature PR -> watch `release.yml`
    -> merge version PR -> watch `release.yml` -> pull `main` and delete branch everywhere), with
    resumable per-worktree state (`.git/vibes-flow-land.json`).
  - Split-token auth (`HEYGRADY_TOKEN` for reading `@heygrady/*` from `vibes-repo`, `GITHUB_TOKEN`
    for publishing own packages, `VIBES_REPO_GIT_TOKEN` for private `uv` git sources) is cleanly
    scoped (`vibes-model/.github/workflows/release.yml:54-68`, `skills/gh-repo/SKILL.md:58-63`).
  - `repo-doctor gh` and `repo-doctor gh protect` / `secrets` automate settings audit, Keychain
    secret sync, and the `"main by PR only"` ruleset (`packages/repo-doctor/docs/gh.md:24-96`).
- **Off spec:**
  - **No GitHub Releases:** `vibes-publish ci` (`ci.ts:95-110`) pushes `<folder>@<version>` tags
    but never creates GitHub Releases (`gh release create`) with changelog notes.
  - **Version PR bypasses CI & forces `required_status_checks: none` on `main`:** Because
    `release.yml` opens `chore/version-packages` using `GITHUB_TOKEN`, GitHub Actions suppresses
    workflows on that PR (`release.yml:9-10`). To let it merge, `repo-doctor gh protect` removes all
    required status checks from `main` (`repo-doctor/docs/gh.md:80-83`). That works only because
    `vibes-flow land` enforces CI on the feature PR client-side; a human or stray tool clicking
    Merge on GitHub has no server-side CI gate.
  - **Workflow drift across repos:** `vibes-repo/.github/workflows/ci.yml:43-44` runs `yarn build`
    while `vibes-model` and `vibes-package` omit it (currently harmless only because neither has TS
    packages to build yet, but fragile when they add one).
  - **Doc drift:** `gh-repo/SKILL.md:171-173` still mentions requiring the CI check for in-branch
    versioning repos, contradicting `gh-repo/SKILL.md:115` and `repo-doctor/docs/gh.md:80-83`.
    `flow/docs/run.md:157` still names the old uppercase done-commit subject
    (`docs(devnotes): RELEASE CEREMONY done <branch>`), whereas `done-commit.ts:9-10` commits
    `docs(devnotes): mark the <branch> release ceremony done`.

### Goal 3: Conventional commits by package

- **On spec:**
  - `vibes-flow commit --plan` / `--apply` (`packages/flow/src/features/commit/plan.ts`,
    `groups.ts`, `messages.ts`) groups changed files by workspace folder, `skills/<name>`,
    `.devnotes`, changesets, and `repo`, validates `<type>(<scope>): <summary>` (<=72 chars,
    `deletesOnly` guard), appends `Committed-by:` trailers, and commits per-group with pathspecs so
    multi-agent trees stay intact.
  - `commit-everything` skill (`skills/commit-everything/SKILL.md`) is well-matched to `vibes-flow
    commit` and works reliably for low-tier commit agents.
- **Off spec:**
  - **`commit-msg` hook is off in all three repos:** `packages/git-hooks/src/config.ts:77` defaults
    `commitMsg: false`, and `vibes-hooks.json` in all three repos only sets
    `{ "protectedBranches": ["main"] }`. Any manual or non-`vibes-flow` commit bypasses
    conventional-commit validation entirely.
  - **Three slightly different parsers/rules:**
    - `publish/src/commits.ts:12` uses `^(\w+)(?:\(([^)]+)\))?(!)?:\s*\S` (accepts missing space
      after `:`, accepts any `\w+` type, lowercases it).
    - `git-hooks/src/commit-msg.ts:36-41` delegates to `publish`'s `parseCommit`, so it accepts
      `FEAT:no-space` and does not check lowercase subject start.
    - `flow/src/features/commit/messages.ts:5` requires `: \S` and known lowercase types, while
      `commit-everything/SKILL.md:95-96` also mandates lowercase first letter in the summary.
  - **Push responsibility overlap:** `vibes-flow commit --apply` pushes `HEAD --follow-tags` on
    every commit pass when `publish.push`/`publish.prs` is true (`plan.ts:170-177`), while
    `work-loop/SKILL.md:183` still lists `git push --follow-tags` as Finish step 6.8.
  - **`post-commit` commit spam:** `git-hooks/src/hooks.ts:66-90` appends `style(<scope>): format`
    and `chore(<folder>): update changeset` commits after user commits. In `vibes-package` and
    `vibes-model` history, `chore(skills): update changeset` accounts for ~30–50% of branch
    commits.

### Goal 4: Fully automated changesets, Python included

- **On spec:**
  - `vibes-publish` handles both Node (`package.json`, optional `deno.json`) and Python
    (`pyproject.toml` + `uv.lock`) workspaces uniformly (`packages/publish/src/packages.ts:29-60`,
    `version.ts:96-145`).
  - Deterministic bump policy from conventional commits since `<folder>@<version>` tag
    (`policy.ts:10-54`, `history.ts:21-67`), including `0.x` breaking->minor, `0.0.0`->`0.1.0`,
    content-package `docs`->patch (`CONTENT_KINDS = ["skills"]`), dependency bump cascading
    (`dependents.ts`), and hand-written changeset overrides for `1.0.0` or custom notes
    (`version.ts:36-45`, `skills/publish/SKILL.md:118-120`).
  - Python packages are released cleanly via `<folder>@<version>` annotated git tags consumed by
    `uv` git sources (`repo-doctor pin`, `vibes-model/packages/rig-core/pyproject.toml:34`).
- **Off spec:**
  - **Dead compatibility tax for `@changesets/cli`:** `.changeset/config.json` and the split
    `.changeset/<folder>.md` vs `.changeset/python/<folder>.md` layout (`changesets.ts:19-28`)
    exist so plain `@changesets/cli` won't choke on Python packages—yet none of the three repos
    install `@changesets/cli`, and `vibes-publish` already recomputes kept changesets from git at
    version time (`version.ts:27`).
  - **`post-commit` `changesetPass` breaks `pre-commit` gate caching:** In a multi-group
    `vibes-flow commit --apply` pass, group 1's `post-commit` writes and commits
    `.changeset/<folder>.md`, which changes `treeKey` (`git-hooks/src/hooks.ts:39-48`), forcing
    group 2's `pre-commit` hook to re-run `yarn check` and `yarn test` even though no source code
    changed.
  - **`vibes-publish version` CLI lacks `--no-tag`:** `applyVersions` supports `options.tag?:
    boolean` (`version.ts:88`), but `packages/publish/src/commands/version.ts:5-14` only exposes
    `--no-commit`.
  - **Strict `x.y.z` only:** `policy.ts:64` rejects prerelease tags (semver `1.0.0-rc.1` / PEP 440
    `1.0.0rc1`) if ever needed.

### Cross-CLI Subagent Worker Commits

- **Current state:**
  - All three vendor sandboxes close `.git` writes (`agy-worker.settings.json`,
    `codex-worker.config.toml`, `claude-worker.settings.json:4-9`).
  - The relay (`templates/relay-agent.claude.md:27-37,81-98`) prepends a standing policy telling
    workers not to commit and to end their report with `commit: requested` if they need one,
    snapshots `git ls-files -mdo --exclude-standard` + `shasum` before/after to print `changed:`,
    and runs `commit-everything` when `commit: requested` appears or the brief asked for a commit.
  - Codex drivers point at `.claude/agents/<worker>.md` (`templates/relay-agent.codex.toml:10`);
    agy drivers paste its body into a swarm brief (`references/other-drivers.md:32-34`).
- **Why it is not smooth yet:**
  1. **Fragile text-sentinel protocol:** `commit: requested` is a free-text line parsed by an LLM
     relay (haiku/luna/hydrogen at low effort) rather than a structured field in `result-<n>.json`
     or a CLI flag on `rig_core.worker`.
  2. **Multi-repo blindspot:** Workers have write access to connected repos (`vibes-repo`,
     `vibes-model`, `vibes-package` in `agy-worker.settings.json:13-14` and
     `codex-worker.config.toml:16-17`), but the relay's `before`/`after` snapshot and
     `commit-everything` pass only run in the driver's `cwd` (`relay-agent.claude.md:38,81,91`).
     Edits in a sibling repo are invisible to `changed:` and missed by the relay's commit pass.
  3. **Whole-tree commit blast radius from a relay:** When a relay runs `commit-everything`, it
     commits *every* dirty file in the shared tree—including in-flight work from the driver or
     sibling agents—and pushes (`plan.ts:175`). That is why the owner had to pull back from
     commit-every-turn to commit-on-request on 2026-12-04 (`agent-workers/SKILL.md:81`).
  4. **Three-harness relay duplication / drift:** Claude uses `.claude/agents/<w>.md`, Codex uses
     `.codex/agents/<w>.toml` delegating to the Claude file, and agy copies the Claude file's body
     into a swarm prompt—and `relay-agent.claude.md` itself is 102 lines of shell recipes executed
     by a low-tier model.

---

## Against Industry Practice

| Practice / Mainstream Standard | Where We Match | Where Our Way Is Justified | Where It Is Just Odd |
| --- | --- | --- | --- |
| **GitHub Flow & short-lived branches** (1 branch per feature/PR, merge to `main`, delete branch) | `main` moves only by merge; branches use `<type>/<slug>`; merged branches are deleted locally and on `origin`. | **Shared hot PR branch** in the main tree with many concurrent agents (`hot-branch.md`) avoids worktree explosion, duplicate installs/caches, and rebase conflicts between agents. Keeping merge commits (`--merge` / `--no-ff`) preserves atomic per-package commits. | `vibes-flow branch` and `ceremony` break without `origin`/`gh`, so the local-only variant promised by `hot-branch.md` isn't actually wired into `vibes-flow`. |
| **Branch Rulesets & Merge Queues** (GitHub Rulesets with required CI checks, or Merge Queue for busy `main`) | Uses modern GitHub Rulesets (`~DEFAULT_BRANCH`, no deletion, no force push, PR required, no bypass actors) rather than legacy branch protection. | **0 approvals** and **no Merge Queue** are justified for a solo-owner / small-team agent workflow where CI green is the gate and throughput on `main` is low. | **Removing `required_status_checks` from `main`** solely because `GITHUB_TOKEN` version PRs don't trigger CI (`gh-repo/SKILL.md:115`) is an odd workaround. The mainstream fix is a GitHub App token (or PAT) in `release.yml` so version PRs trigger CI and `main` keeps a real server-side CI gate. |
| **Conventional Commits 1.0 & `commitlint`** (strict `<type>(<scope>): <desc>`, space after `:`, enforced in `commit-msg` hook) | Uses standard types, scopes by package, `!` / `BREAKING CHANGE:` footers, and 72-char header limit. | **Non-blocking `pre-commit` check/test gates** (`vibes-hooks` `block: false`) are justified in a shared multi-agent tree where red in-flight work must still be checkpointed. `Committed-by:` trailers give clear auditability for agent commits. | **`commit-msg` hook is off by default** across all three repos even though it is cheap and hard-to-undo (`github-mode.md:196-197` literally says it may block). And `publish/src/commits.ts` vs `flow/messages.ts` vs `commit-msg.ts` don't share one strict Conventional Commits 1.0 parser. |
| **Changesets (`@changesets/cli` + `changesets/action`), `release-please`, `semantic-release`** | Our `vibes-publish ci` implements the exact **`release-please` / `changesets/action` version-PR pattern**: conventional commits -> version PR on `main` -> merge triggers tag + publish. | **Custom `vibes-publish`** is justified because `@changesets/cli` does not natively support Python/uv workspaces (`pyproject.toml` + `uv.lock`) or content-package `docs` bumps, and `semantic-release` doesn't fit multi-package monorepos cleanly without heavy plugins. | **Keeping `.changeset/config.json` + committing `chore(<folder>): update changeset` on every `post-commit`** is odd: `@changesets/cli` isn't installed, `planVersions` recomputes from git anyway, and the extra commits pollute git history and bust `pre-commit`'s `treeKey` cache. `release-please` derives the version PR purely from git history with zero per-commit metadata churn. |
| **Monorepo Tag Naming & GitHub Releases** (`<pkg>@<ver>` tags + GitHub Releases with changelog notes) | `<folder>@<version>` annotated tags match Changesets/Lerna monorepo convention (and avoid `@scope/` slashes in git refs). | Using `<folder>` rather than `@heygrady/<repo>-<folder>` keeps tags short and consistent across TS and Python (`rig-core@0.18.0`, `flow@0.11.4`). | **No GitHub Releases (`gh release create`)** despite `release.yml` already having `contents: write` and `vibes-publish` already generating per-version changelog sections (`changelog.ts`). |
| **Python Versioning from Git Tags** (`hatch-vcs` / `setuptools-scm` + PEP 440 vs static `pyproject.toml`) | Uses `uv` workspaces, `uv.lock`, and pinned `{ git, tag, subdirectory }` dependencies for private cross-repo Python packages. | **Static `version = "x.y.z"` in `pyproject.toml`** bumped by `vibes-publish` is justified over `hatch-vcs`/`setuptools-scm` in a monorepo: dynamic VCS versioning tools assume one repo-wide `v*` tag prefix and struggle with per-package `<folder>@<version>` tags in a subdirectory without fragile tag-regex hacks. | Nothing odd here—this is actually cleaner than `hatch-vcs` for a hybrid TS+Python monorepo. Only note: `policy.ts:64` doesn't support prerelease suffixes if ever needed. |
| **Git Hooks (`lefthook` / `lint-staged` / `pre-commit`)** | Uses `core.hooksPath = .githooks` (portable, no husky magic), formats only clean staged files, caches gate results by `treeKey`, and guards `main` in `pre-push`. | **`post-commit` format commits** (`style(<scope>): format`) avoid mutating the index mid-commit in a shared multi-agent tree where files can be edited concurrently. | Running `changesetPass` in `post-commit` busts `pre-commit`'s `treeKey` cache during `vibes-flow commit --apply`. Also, `vibes-flow commit --plan` already runs `yarn fmt`, `yarn check`, `yarn test`, and then `--apply` triggers `pre-commit` to run `yarn check` and `yarn test` *again* on group 1 (and again after every changeset commit). |
| **Sandboxed Cross-CLI Agent Commits** (isolated worktrees or patch handoff vs shared tree) | Keeping `.git` closed in worker sandboxes is good defense-in-depth (prevents rogue `reset`, `push --force`, or branch switches). | Keeping workers in the **shared tree** (instead of per-worker worktrees) is justified when workers need the repo's `.local/` data, caches, and live linked packages without multi-GB copies. | Having a **low-tier LLM relay** run `shasum` diffs in bash, parse a free-text `commit: requested` line, and trigger a whole-tree `commit-everything` pass (blind to connected repos) is brittle. The clean pattern is moving snapshot/diff/commit-scope plumbing into `rig_core.worker` (code, not prompt) and letting the driver—not the relay—own commits by default. |

---

## The Plan

Ordered by value for effort. Tags: **`fix`** (bug or doc drift), **`align`** (closer to industry
standard), **`decide`** (needs the owner's call before changing).

### Phase 1: Quick Fixes & Doc Drift (High value, low effort)

1. **`fix` — Stop `post-commit` from busting `pre-commit`'s gate cache (and decide on kept changeset commits)**
   - *Change:* First, either exclude `.changeset/` from `treeKey` in `git-hooks` OR (preferred, see
     Phase 2 item 5) stop `post-commit` from committing `.changeset/<folder>.md` on every commit.
     Also have `vibes-flow commit --plan` seed `.git/vibes-hooks/last.json` (or pass `--no-verify`
     only for the gate—not formatting—when `--plan` just ran on the same `treeKey`) so `--apply`
     doesn't immediately re-run `yarn check && yarn test` right after `--plan`.
   - *Files:* `vibes-repo/packages/git-hooks/src/hooks.ts`, `vibes-repo/packages/git-hooks/src/git.ts`,
     `vibes-repo/packages/flow/src/features/commit/plan.ts`.
   - *Why:* Eliminates redundant 30–60s check/test runs on every multi-group commit pass (Seam #11).
   - *Done-when:* A 3-group `vibes-flow commit --apply` runs `yarn check` + `yarn test` at most
     once (zero times if `--plan` already ran on the same tree), verified by a `git-hooks` test.

2. **`fix` — Enable `commitMsg: true` and unify Conventional Commits 1.0 parsing**
   - *Change:* Tighten `packages/publish/src/commits.ts:12` to require a space after `:` (`: \S`)
     and lowercase type per Conventional Commits 1.0, share the parser/validator across
     `publish`, `git-hooks/src/commit-msg.ts`, and `flow/src/features/commit/messages.ts`, and
     default `commitMsg: true` in `vibes-hooks` (and enable it in `vibes-repo`, `vibes-model`,
     `vibes-package` `vibes-hooks.json`).
   - *Files:* `vibes-repo/packages/publish/src/commits.ts`,
     `vibes-repo/packages/git-hooks/src/commit-msg.ts`,
     `vibes-repo/packages/git-hooks/src/config.ts`,
     `vibes-repo/packages/flow/src/features/commit/messages.ts`,
     `{vibes-repo,vibes-model,vibes-package}/vibes-hooks.json`.
   - *Why:* Closes the gap where manual/ad-hoc commits bypass conventional-commit formatting and
     silently fail to trigger version bumps; aligns with `github-mode.md:196-197`.
   - *Done-when:* `git commit -m "wip"` or `"feat:no-space"` is rejected by `.githooks/commit-msg`
     in all three repos; `Merge ...` / `Revert "..."` still pass; unit tests cover edge cases.

3. **`fix` — Reconcile stale docs and minor CLI seams**
   - *Change:*
     - Update `vibes-package/AGENTS.md:5-9,40-41,100-101,144` to reflect its actual GitHub-mode
       state (`origin`, `ci.yml`, `release.yml`, pinned `@heygrady/*` tools).
     - Update `vibes-repo/skills/gh-repo/SKILL.md:171-173` to match `SKILL.md:115` and
       `repo-doctor/docs/gh.md:80-83` (no required checks unless Phase 3 adopts an App token).
     - Update `vibes-repo/packages/flow/docs/run.md:157` to match `done-commit.ts:9-10`.
     - Update `vibes-repo/skills/agents-doctor/references/template.md:10-12` to stop recommending
       `git push origin main --follow-tags` (conflicts with `pre-push` and `hot-branch.md`).
     - Update `vibes-repo/skills/work-loop/SKILL.md:183` and `references/github-mode.md:67` to
       align with `vibes-flow commit --apply` auto-push and `references/worktree.md` (Seams #9, #10).
     - Add `inLinkedWorktree` guard to `vibes-repo/packages/flow/src/commands/finish.ts` (Seam #4)
       and `--no-tag` flag to `vibes-repo/packages/publish/src/commands/version.ts` (Seam #7).
   - *Files:* Listed above.
   - *Why:* Removes every verified doc/code contradiction so agents stop hitting false rules.
   - *Done-when:* `yarn check` and `yarn test` pass; each seam in `git-inventory.md` #1–#4, #7–#10 is
     closed.

### Phase 2: Real Local-Only Mode & Clean Automated Changesets (High value, medium effort)

4. **`fix` — Wire local-only mode (`publish.remote: "none"` or no remote) through `vibes-flow`**
   - *Change:*
     - Introduce one remote helper in `packages/flow` reading `vibes.json` `publish.remote` (like
       `publish/src/release-facts.ts:101`) instead of hardcoding `"origin"` across 11 files
       (Seam #5).
     - Update `openBranch` (`flow/src/features/branch/open.ts:43-46`): when `publish.remote ===
       "none"` or the remote doesn't exist in git, cut `<type>/<slug>` from local `main` without
       `git fetch` or `git push`.
     - Add a true local-only branch to `ceremony()` (`flow/src/features/ceremony/ceremony.ts`):
       when `!hasRemote` (no upstream or `publish.remote === "none"`), run `announce -> clean ->
       pin -> gate -> version -> local merge (--no-ff into main) -> tag -> delete branch -> next`
       (delegating the merge/tag/cleanup to `vibes-publish release` rather than `prStep`/`finish`).
   - *Files:* `vibes-repo/packages/flow/src/git.ts`,
     `vibes-repo/packages/flow/src/features/branch/open.ts`,
     `vibes-repo/packages/flow/src/features/ceremony/ceremony.ts`, plus the hardcoded-`origin`
     callers in `packages/flow/src/features/`.
   - *Why:* Fulfills Goal 1: local repos can use the exact same `vibes-flow branch` and
     `vibes-flow ceremony` commands without GitHub or PRs.
   - *Done-when:* Integration tests in `packages/flow/tests/` pass for a temp git repo with no
     remote and `publish.remote: "none"` running `branch -> commit -> ceremony --next`.

5. **`decide` + `align` — Drop per-commit `chore(<folder>): update changeset` commits (pure `release-please` style)**
   - *Decision for owner:* Do we still want `.changeset/<folder>.md` kept-changeset files committed
     on every `post-commit`, given that (a) `@changesets/cli` is not installed in any repo, (b)
     `vibes-publish` recomputes bumps directly from git history (`version.ts:27`), and (c)
     hand-written `.changeset/<name>.md` files still work for explicit overrides (like `1.0.0`)?
   - *Change (if yes):* Remove `changesetPass` from `post-commit` (`git-hooks/src/hooks.ts:71-72`),
     keep `vibes-publish status` as the read-only preview of pending bumps, keep hand-written
     `.changeset/*.md` override support in `planVersions`, and stop requiring `.changeset/config.json`
     just to enable versioning.
   - *Files:* `vibes-repo/packages/git-hooks/src/hooks.ts`,
     `vibes-repo/packages/publish/src/hook.ts`,
     `vibes-repo/skills/publish/SKILL.md`,
     `vibes-repo/skills/commit-everything/SKILL.md`.
   - *Why:* Eliminates ~30–50% noise commits on feature branches, removes the `treeKey` cache-bust
     permanently, and aligns with `release-please` (git history is the single source of truth;
     manual overrides remain supported).
   - *Done-when:* Committing a `feat(x): ...` makes one commit (no follow-up changeset commit),
     `vibes-publish status` and `vibes-publish ci` still compute identical versions and changelogs
     for both TS and Python packages.

### Phase 3: Full GitHub CI Release Automation (High value, medium effort)

6. **`align` — Create GitHub Releases automatically in `vibes-publish ci`**
   - *Change:* In `packages/publish/src/ci.ts:104-108`, right after pushing each `<folder>@<version>`
     tag, run `gh release create <tag> --title <tag> --notes <changelog-section>` (idempotent:
     skip if `gh release view <tag>` already succeeds, matching `--tolerate-republish`). Reuse the
     changelog section already generated by `packages/publish/src/changelog.ts`.
   - *Files:* `vibes-repo/packages/publish/src/ci.ts`,
     `vibes-repo/packages/publish/src/changelog.ts`,
     `vibes-repo/packages/publish/tests/ci.test.ts`,
     `vibes-repo/skills/publish/SKILL.md`.
   - *Why:* Fulfills Goal 2 ("GitHub Packages, tags, Actions, releases") with zero new permissions
     (`release.yml` already has `contents: write` and `GH_TOKEN`).
   - *Done-when:* Merging a version PR in `vibes-repo` / `vibes-model` / `vibes-package` creates a
     GitHub Release for every newly tagged TS and Python package with its CHANGELOG notes, and a
     manual `workflow_dispatch` rerun is idempotent.

7. **`decide` + `align` — Restore server-side required CI checks on `main` via a GitHub App token (optional)**
   - *Decision for owner:* Is the current client-side CI gate (`vibes-flow land` waits for CI;
     `main` ruleset has `required_status_checks: none`) acceptable, or do we want true server-side
     branch protection on `main`?
   - *Change (if server-side protection is wanted):* Mint a tiny personal GitHub App (installed on
     `heygrady/*` with `contents: write`, `pull_requests: write`), generate an installation token
     in `release.yml` (`actions/create-github-app-token`) for opening/updating
     `chore/version-packages`. Because App tokens *do* trigger `ci.yml` on PRs, `repo-doctor gh
     protect` can then require the `check-test` status check on `main` without blocking version PRs
     (and `land-pr.ts` waits for `check-test` on the version PR before merging).
   - *Files:* `{vibes-repo,vibes-model,vibes-package}/.github/workflows/release.yml`,
     `vibes-repo/packages/repo-doctor/src/gh/protect.ts`,
     `vibes-repo/packages/flow/src/features/land/land-pr.ts`,
     `vibes-repo/skills/gh-repo/SKILL.md`.
   - *Why:* Aligns with standard GitHub Rulesets practice—`main` is genuinely CI-gated server-side
     even if a human or another tool clicks Merge in the GitHub UI.
   - *Done-when:* `chore/version-packages` triggers `ci.yml`, `main` ruleset requires `check-test`,
     and `vibes-flow land` merges both feature and version PRs cleanly.

8. **`align` — Standardize `ci.yml` across repos (`yarn build` + `VIBES_TEST_REPORT`)**
   - *Change:* Keep `ci.yml` structurally identical across `vibes-repo`, `vibes-model`, and
     `vibes-package` (run `yarn build` conditionally if a `build` script exists, or via a shared
     reusable workflow / `repo-doctor` check), and wire `VIBES_TEST_REPORT` in `vite.config.ts`
     where TS tests exist (Seam #12).
   - *Files:* `{vibes-model,vibes-package}/.github/workflows/ci.yml`,
     `vibes-repo/packages/repo-doctor/src/rules/`.
   - *Why:* Prevents silent build-step omissions when TS packages are added to `vibes-model` or
     `vibes-package`.
   - *Done-when:* `repo-doctor` flags missing `build` step in `ci.yml` whenever root `package.json`
     defines `build`.

### Phase 4: Smooth Cross-CLI Subagent Worker Commits (High value, medium effort)

9. **`align` — Move tree-diffing and commit-request signaling from relay prompts into `rig_core.worker`**
   - *Change:*
     - Have `rig_core.worker` itself snapshot `git status` / file hashes before and after each turn
       across the primary repo **and** any declared connected repos (`writable_roots` /
       `write_file` mounts), and write `changed_by_repo: { "<repo>": ["path", ...] }` into
       `result-<n>.json`.
     - Replace the free-text `commit: requested` parsing with a structured field in
       `result-<n>.json` (e.g. `commit_requested: bool`, parsed deterministically by the launcher
       from the worker's response footer or structured output).
     - Shrink `relay-agent.claude.md` (and Codex/agy adapters) from 102 lines of bash/`shasum`/`diff`
       recipes to a thin wrapper that simply calls `rig_core.worker` and reads `result-<n>.json`.
   - *Files:* `vibes-model/packages/rig-core/src/rig_core/worker.py`,
     `vibes-model/packages/rig-core/src/rig_core/worker_turns.py`,
     `vibes-repo/skills/agent-workers/templates/relay-agent.claude.md`,
     `vibes-repo/skills/agent-workers/templates/relay-agent.codex.toml`,
     `vibes-repo/skills/agent-workers/references/other-drivers.md`.
   - *Why:* Eliminates brittle bash-in-prompt execution by low-tier relays, fixes the connected-repo
     blindspot (`changed_by_repo` surfaces edits in `vibes-repo`/`vibes-package` too), and makes
     Claude, Codex, and agy relays behave identically.
   - *Done-when:* A `hydrogen` or `terra` turn that edits files in `vibes-model` and `vibes-repo`
     reports exact per-repo `changed_by_repo` in `result-<n>.json` with zero bash diffing in the
     relay prompt.

10. **`decide` + `align` — Scoped commit option for relays vs driver-owned commits**
    - *Decision for owner:* When a relay commits on request (`commit: requested`), should it
      continue running whole-tree `commit-everything` (current policy: fast, sweeps up everything on
      the shared branch), or should `vibes-flow commit --plan --paths <changed>` support committing
      *only* the worker's `changed_by_repo` paths (leaving the driver's own in-flight edits
      uncommitted until the driver's finish)?
    - *Change (if scoped commits are chosen):* Add `--paths-from <file>` to `vibes-flow commit
      --plan`, so a relay committing on behalf of a worker only plans/commits the files that worker
      actually touched (per repo in `changed_by_repo`), while whole-tree `commit-everything` remains
      the driver's finish step.
    - *Files:* `vibes-repo/packages/flow/src/features/commit/plan.ts`,
      `vibes-repo/packages/flow/src/commands/commit.ts`,
      `vibes-repo/skills/agent-workers/SKILL.md`,
      `vibes-repo/skills/agent-workers/templates/relay-agent.claude.md`.
    - *Why:* Eliminates the surprise of a background worker's relay committing and pushing the
      driver's half-written files mid-task, while keeping `.git` safely closed in worker sandboxes.
    - *Done-when:* A worker turn with `commit: requested` commits only its own touched paths (in
      each touched repo) without staging unrelated dirty files in the shared tree; tested in
      `packages/flow/tests/`.
