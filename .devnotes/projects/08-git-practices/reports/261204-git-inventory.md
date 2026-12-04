# Git & GitHub Inventory (`vibes-repo`, `vibes-model`, `vibes-package`)

Factual inventory of every `git` / `gh` operation, configuration, hook, CI workflow, script, and instruction across `~/projects/vibes-repo`, `~/projects/vibes-model`, and `~/projects/vibes-package`.

---

## 1. Branching

### Hot shared PR branch & branch naming
- **`vibes-repo/packages/flow/src/features/branch/name.ts:2-25`**: Validates branch names as `<type>/<slug>` using conventional types (`feat`, `fix`, `chore`, `docs`, `refactor`, `test`, `perf`, `build`, `ci`, `style`, `revert`) and lowercase alphanumeric/hyphen/dot slug.
- **`vibes-repo/skills/work-loop/SKILL.md:101-107`**: Instructs working on the shared hot branch (`<type>/<slug>`, `vibes-flow branch`) checked out in the main tree; `"never switch, stash or reset"`. Reason: multiple sessions share the main tree and `main` moves only by merge.
- **`vibes-repo/skills/work-loop/references/hot-branch.md:13-22`**: Declares a feature-branch hot branch (`<type>/<slug>`) as the baseline in every repo (GitHub or local-only), with `main` moving only by merge (PR in GitHub mode, `git merge --no-ff` locally).
- **`vibes-repo/skills/work-loop/references/github-mode.md:32-33,42-44,61-72`**: Run `git branch --show-current` and `git branch --list '*/*'` before branching; if already on a feature branch, stay on it and `"never switch, stash, reset or open a worktree, and you do not open a second branch"`. Reason: `"main is guarded by CI, not a hot branch"`.
- **`vibes-repo/skills/repo-create/SKILL.md:112-114`**: New repos work on a feature-branch hot branch from the first commit on (`vibes-flow branch`), even if local-only.
- **`vibes-repo/skills/agents-doctor/references/template.md:22-24`**: Root `AGENTS.md` template declares the one checked-out feature branch (`<type>/<slug>`).
- **`vibes-repo/skills/agent-workers/templates/relay-agent.claude.md:33-34`**: Standing policy prepended to every worker brief: `"never switch branches, stash, reset or revert files you did not change."`

### Opening and joining (`vibes-flow branch`)
- **`vibes-repo/packages/flow/src/features/branch/open.ts:35-48`** & **`flow/src/git.ts:30`**: `currentBranch` runs `git branch --show-current`; if on any feature branch (`!== "main"`), returns `{ action: "joined" }` without changing anything (`"never switching"`).
- **`vibes-repo/packages/flow/src/features/branch/open.ts:36-46`**: On `main` (or detached `HEAD` in a linked worktree at `origin/main`), checks `git rev-parse -q --verify refs/heads/<name>` (`:41`), runs `git fetch -q origin` (`:43`), `git status --porcelain --untracked-files=no` (`:17`), `git switch -q -c <name> --no-track origin/main` (`:45`), `git push -q -u origin <name>` (`:46`), and appends `- BRANCH OPEN: <branch>, <what>, HH:MM; ...` to today's log (uncommitted).
- **`vibes-repo/packages/flow/src/features/ceremony/ceremony.ts:218-230`**: With `--next <type>/<slug> "<what>"`, calls `openBranch`, commits `docs(devnotes): open <next>` (`git add -- <rel>`, `git commit -q -m ... -- <rel>`), runs `relinkAll`, and runs `git push -q origin HEAD --follow-tags`.
- **`vibes-repo/skills/work-loop/references/github-mode.md:124-126`**: Manual post-ceremony next branch: `git switch -c <type>/<slug>` from `main` and `repo-doctor link`.

### Local mode without GitHub
- **`vibes-repo/packages/vibes-config/src/config.ts:17-20`**: `publish.remote` (`"none"` opts out of GitHub), `publish.push`, `publish.prs` (GitHub mode).
- **`vibes-repo/packages/publish/src/release.ts:78-83`**: In `localStage` when `!f.viaPr` and not on `main`, runs `git switch -q main` and `git merge --no-ff -q -m "Merge branch '<branch>'" <branch>`.

### Worktrees
- **`vibes-repo/packages/flow/src/git.ts:56-64`**: `inLinkedWorktree` compares `git rev-parse --path-format=absolute --git-dir` vs `--git-common-dir` (`"a linked worktree can never git switch main"`).
- **`vibes-repo/packages/flow/src/features/ceremony/ceremony.ts:70`**: Outside GitHub mode, refuses `worktree` (`"tags belong to every worktree of the repo, not to this one"`). Allowed in GitHub mode.
- **`vibes-repo/packages/flow/src/features/finish/to-main.ts:10-16`**: After landing, `git fetch -q origin`; if `inLinkedWorktree`, runs `git switch -q --detach origin/main` (else `git switch -q main` + `git pull -q --ff-only origin main`).
- **`vibes-repo/packages/flow/src/features/ceremony/resume.ts:31-38`**: Ceremony/land state files use `git rev-parse --git-path <name>` (`vibes-flow-ceremony.json`, `vibes-flow-land.json`) so state is per-worktree (`"never committed, never dirty"`).
- **`vibes-repo/skills/work-loop/references/worktree.md:12-65`**: For exceptional changes or fresh portability checks: `git worktree add ../<repo>.<slug> -b <type>/<slug>`, `yarn && uv sync`, `yarn vibes-hooks install`; land via `vibes-flow ceremony`/`land` in GitHub mode or `git merge --no-ff`, `git worktree remove`, `git branch -d` locally.

---

## 2. Commits

### Conventional commits & grouping by package
- **`vibes-repo/packages/flow/src/features/commit/messages.ts:9-59`**: Validates `<type>(<scope>): <summary>` (`feat|fix|refactor|perf|test|docs|style|build|chore|ci|revert`, max 72 chars; `deletesOnly` cannot start with `feat` or `: add`).
- **`vibes-repo/packages/flow/src/features/commit/groups.ts:26-138`**: Groups `git status --porcelain=v1 -z --untracked-files=all` (`changes.ts:36`) by `skills/<name>`, workspace folder, `devnotes`, `changeset:<name>`, and `repo` (lockfiles ride with a single changed workspace, else `repo`). Reads `git config --get core.ignorecase` (`:53`).
- **`vibes-repo/AGENTS.md`**, **`vibes-model/AGENTS.md`**, **`vibes-package/AGENTS.md`**: Each declares repo-specific commit scopes (e.g. `rig-core`, `repo`, `docs(devnotes)`, `docs`).

### `vibes-flow commit --plan/--apply` and `commit-everything`
- **`vibes-repo/packages/flow/src/features/commit/plan.ts:43-62`**: `--plan` refuses mid-merge/rebase/cherry-pick/revert (`MERGE_HEAD`, `rebase-merge`, `rebase-apply`, `CHERRY_PICK_HEAD`, `REVERT_HEAD` in `changes.ts:16-32`), runs `yarn fmt`, `yarn check`, `yarn test` (red gates are reported, not blocking: `"red work is committed as it is"`), reads `git rev-parse --short HEAD` (`:59`).
- **`vibes-repo/packages/flow/src/features/commit/plan.ts:87-179`**: `--apply` stages per group (`git add -A -- ...addable`, `:162`) and runs `git commit -q -m <message> -- ...paths` (`:89`), retrying without pathspec on `"will not add file alias"` if nothing outside the group is staged (`:90-97`). Pushes `git push -q origin HEAD --follow-tags` (`:175`) if `--push` or `vibes.json` `publish.push` / `publish.prs` is true (unless `publish.remote === "none"` or `publish.push === false`).
- **`vibes-repo/skills/commit-everything/SKILL.md:26-60,73,83-160`**: Whole-tree commit pass (`git status --short`, `git diff --stat`). Uses `vibes-flow commit --plan` / `--apply` when available, or manual `git add <paths>` + `git commit -m "..." -- <paths>` (never `git add -A`, `git add -p`, `stash`, `reset`, `checkout`, `switch`, `rebase`, `--amend`, or `git push`).

### Trailers & automated commits
- **`vibes-repo/packages/flow/src/features/commit/messages.ts:54-55`** & **`vibes-repo/skills/commit-everything/SKILL.md:45,98`**: Appends `Committed-by: <model> (<effort>), commit pass` after a blank line.
- **`vibes-repo/packages/git-hooks/src/hooks.ts:84`** & **`git-hooks/src/git.ts:63-76`**: `post-commit` commits `style(<scope>): format` + `Committed-by: vibes-hooks (post-commit), format pass` via `git commit --only --no-verify -q -m <msg> -- ...files`.
- **`vibes-repo/packages/publish/src/hook.ts:35-37`** & **`publish/src/git.ts:53-66`**: `post-commit` commits `chore(<folder>): update changeset` + `Committed-by: vibes-publish (post-commit), changeset pass` via `git add --intent-to-add` + `git commit --only --no-verify`.
- **`vibes-repo/packages/publish/src/version.ts:136,154`**: Commits `chore(version): <folder>@<version>` + `Committed-by: vibes-publish (version step)` via `--only --no-verify`.
- **`vibes-repo/packages/flow/src/features/ceremony/ceremony.ts:111-119,224-225`**, **`pin.ts:158-192`**, **`done-commit.ts:9-10,41-57`**: Commits `docs(devnotes): announce the <branch> release ceremony`, `chore(repo): pin <names>`, `docs(devnotes): mark the <branch> release ceremony done` (and `revert` if merge fails), `docs(devnotes): open <next>`, `chore(repo): relink <names>`.

### Who commits (agents, relays, workers)
- **`vibes-repo/skills/work-loop/SKILL.md:67,70-74,174-177`**: Commits are delegated at step 6 to a low-low agent (`commit-everything`) after `board-upkeep`.
- **`vibes-repo/skills/agent-workers/templates/claude-worker.settings.json:4-9`** & **`templates/relay-agent.claude.md:29-32,41,85,91-97`**: Worker sandboxes deny `Edit(./.git/**)`, `Bash(git commit:*)`, `Bash(git push:*)`. Relays snapshot with `git ls-files -mdo --exclude-standard` and run `commit-everything` only when requested.

---

## 3. Hooks

### Installation & config
- **All three repos (`.githooks/{pre-commit,post-commit,pre-push}`, `vibes-hooks.json`, `.git/config`)**: Installed via `yarn vibes-hooks install`; `.git/config:8` sets `core.hooksPath = .githooks`. `vibes-hooks.json` in all three repos is `{ "protectedBranches": ["main"] }`.
- **`vibes-repo/packages/git-hooks/src/install.ts:17,39-88`**: Writes `.githooks/` scripts (each honoring `[ "$VIBES_HOOKS" = "off" ] && exit 0`), sets `core.hooksPath = .githooks` (or `extensions.worktreeConfig = true` + `--worktree` in linked worktrees), and calls `applyBackup(root)` (`tmutil` exclusions).
- **`vibes-repo/packages/repo-doctor/src/rules/hooks.ts:7-51`**: Warns if `.githooks/pre-push` is missing or `git config --get core.hooksPath` is not `.githooks`.

### What each hook runs, time budgets, and refusals
- **`pre-commit` (`vibes-repo/packages/git-hooks/src/hooks.ts:26-60`, `format.ts:12-28`, `gates.ts:22-55`, `config.ts:52-82`)**:
  - Reads `git diff --cached --name-only --diff-filter=ACMR -z` (`git.ts:30`) and `git diff --name-only -z -- ...files` (`git.ts:36`) to skip files with unstaged edits.
  - Formats clean staged files (`vp fmt` / `ruff format`), writes `.git/vibes-hooks/formatted`.
  - Computes `treeKey` via temp `GIT_INDEX_FILE` + `git add -A` + `git write-tree` (`git.ts:49-60`); skips if `.git/vibes-hooks/last.json` matches.
  - Runs `yarn check` and `yarn test` in parallel (`VIBES_ENV=ci`, `GIT_INDEX_FILE` deleted) with a **60s** `timeoutSeconds` (`SIGKILL` on timeout), logging to `.git/vibes-hooks/<gate>.log`. Exits **0** unless `vibes-hooks.json` sets `"block": true` (`"Hooks surface; CI gates the merge"`, `github-mode.md:192`).
- **`post-commit` (`vibes-repo/packages/git-hooks/src/hooks.ts:66-100`)**:
  - No-ops if `VIBES_HOOKS_FORMAT_COMMIT` or `VIBES_PUBLISH_COMMIT` is set.
  - Commits `.git/vibes-hooks/formatted` as `style(<scope>): format`, then runs `publish.changesetPass` if `.changeset/config.json` exists.
- **`pre-push` (`vibes-repo/packages/git-hooks/src/pre-push.ts:13-48`)**:
  - **Refuses (exit 1)** any push or delete (`localSha` all zeros) to `protectedBranches` (`["main"]`), except initial creation (`!deletes && ZERO.test(remoteSha)`).
- **`commit-msg` (`vibes-repo/packages/git-hooks/src/commit-msg.ts:26-43`)**:
  - Opt-in via `vibes-hooks.json` `commitMsg: true` (refuses non-conventional or >72-char headers) or `{ "command": "..." }`.

---

## 4. Landing

### `vibes-flow ceremony` & `vibes-flow land`
- **`vibes-repo/packages/flow/src/features/ceremony/log.ts:45-157`**: Reads last 7 days of `.devnotes/log/<YYYY-MM-DD>[-<login>].md` (login from `VIBES_LOG_LOGIN` or `gh api user --jq .login`, `:125`) for `BRANCH OPEN`, `RELEASE CEREMONY`, `RELEASE CEREMONY done`, and `HOLD` lines.
- **`vibes-repo/packages/flow/src/features/ceremony/ceremony.ts:61-247`**:
  - **GitHub mode** (`publish.prs === true`): `announce` (commits `RELEASE CEREMONY`) -> `clean` -> `pin` -> `gate` -> `pr` (`git push -q -u origin HEAD --follow-tags`, builds body from `.github/pull_request_template.md` + `git log --format=%s --reverse origin/main..HEAD`, runs `gh pr create`) -> `land` (`landPr`) -> `next`.
  - **Outside GitHub mode**: `announce` -> `clean` -> `pin` -> `gate` -> `version` -> `pr` -> `wait` -> checkpoint (unless `--merge`/`--through`) -> `finish` -> `release` -> `next`.
- **`vibes-repo/packages/flow/src/features/land/land-pr.ts:109-246`** & **`github.ts:32-121`**:
  - Polls `gh pr view <branch> --json ...` (`pr.ts:108-118`, comparing `headRefOid` against `refs/remotes/origin/<branch>`) every 15s up to 1 hr (`wait.ts:31-61`).
  - `mergeWithDoneLine` (`done-commit.ts:27-154`): commits `RELEASE CEREMONY done` on branch, pushes, runs `gh pr merge <n> --merge` (never `--admin` or `--auto`), reverts done-commit if merge fails.
  - Watches `release.yml` via `gh run list --workflow release.yml --commit <sha>` (15s polls up to 30m), finds open `chore/version-packages` or `changeset-release/main` PR via `gh pr list --state open`, merges it with `gh pr merge <n> --merge`, watches `release.yml` on the version PR merge commit, then runs `land()`.

### Branch clean-up & local merge
- **`vibes-repo/packages/flow/src/features/finish/land.ts:27-48`** & **`publish/src/merge.ts:38-57`**: `toMain` switches to `main` + `git pull --ff-only` (or `--detach origin/main` in worktree); `deleteMergedBranch` runs `git branch -q -d <branch>`, `git push -q <remote> --delete <branch>`, verifies deletion with `git ls-remote --heads`, and runs `git fetch -q --prune <remote>`.
- **`vibes-repo/skills/work-loop/references/hot-branch.md:15-16,45-49`** & **`publish/src/release.ts:78-83`**: Local-only repos merge with `git merge --no-ff` at ceremony and delete the local branch (`git branch -q -d`).

---

## 5. Versioning and changesets

- **`.changeset/config.json:1-12`** (identical in all three repos): `"commit": false`, `"access": "restricted"`, `"baseBranch": "main"`, `"updateInternalDependencies": "patch"`, `"privatePackages": { "version": true, "tag": true }`.
- **`vibes-repo/packages/publish/src/policy.ts`**, **`commits.ts`**, **`dependents.ts`**: Conventional commits since `<folder>@<version>` tag (`git rev-parse -q --verify refs/tags/<tag>`, `history.ts:23`) or manifest version change (`git log -G`, `:38`) drive bumps: `feat` -> minor, `fix`/`perf`/`revert` -> patch, `!`/`BREAKING CHANGE:` -> major (`minor` below `1.0.0`), `docs` in `kind: "skills"` -> patch.
- **`vibes-repo/packages/publish/src/changesets.ts:24-59`** & **`hook.ts:16-46`**: `post-commit` writes `.changeset/<folder>.md` (TS) and `.changeset/python/<folder>.md` (Python, hidden from Changesets' top-level reader) and commits `chore(<folder>): update changeset`.
- **`vibes-repo/packages/publish/src/version.ts:96-199`**: `applyVersions` refuses dirty targets (`git status --porcelain -z`) or existing tags, updates `package.json` / `pyproject.toml`, `<folder>/CHANGELOG.md`, and `uv.lock`, deletes used changesets, commits `chore(version): <folder>@<version>`, and creates annotated tag `git tag -a <folder>@<version> -m <tag>` (unless `tag: false` or `--no-commit`).
- **`vibes-repo/packages/publish/src/ci.ts:38-178`**: In GitHub mode, `vibes-publish ci` on `main` switches to `chore/version-packages` (`git switch -q -C`), runs `applyVersions(..., { tag: false })`, force-pushes `chore/version-packages`, and creates/updates (or closes if nothing pending) the version PR via `gh pr create|edit|close`.

---

## 6. Publishing

- **`.github/workflows/ci.yml`** & **`release.yml`**:
  - **`vibes-repo`**: `ci.yml` runs `yarn install --immutable`, `uv sync --locked`, `yarn build`, `yarn check`, `yarn test` (`VP_GIT_HOOKS: "0"`). `release.yml` runs `yarn vibes-publish ci` on `push` to `main` with `fetch-depth: 0` and `GITHUB_TOKEN`.
  - **`vibes-model`**: `ci.yml` and `release.yml` require `HEYGRADY_TOKEN` (for `@heygrady/*` npm installs) and `VIBES_REPO_GIT_TOKEN` (`git config --global url."https://x-access-token:${VIBES_REPO_GIT_TOKEN}@github.com/heygrady/".insteadOf "https://github.com/heygrady/"` for `uv sync --locked`); `release.yml` switches `YARN_NPM_AUTH_TOKEN` from `HEYGRADY_TOKEN` at install to `GITHUB_TOKEN` at `yarn vibes-publish ci`.
  - **`vibes-package`**: `ci.yml` and `release.yml` require `HEYGRADY_TOKEN` (same split-token `release.yml` as `vibes-model`), without `VIBES_REPO_GIT_TOKEN`.
- **Root `package.json`** (all three repos): `"release:destinations": "yarn workspaces foreach -A --no-private npm publish --tolerate-republish"` publishes TS packages to `https://npm.pkg.github.com` (`.yarnrc.yml` `npmScopes.heygrady`).
- **`vibes-repo/packages/publish/src/ci.ts:66-112`**: `vibes-publish ci` tags untagged non-`0.0.0` versions (`git tag -a <tag> -m <tag> <commit>`), runs `yarn build` + `yarn release:destinations`, and pushes tags (`git push -q <remote> refs/tags/<tag>...`) *after* publishing. Python packages are released by pushing `<folder>@<version>` git tags.

---

## 7. Cross-repo

- **`vibes-repo/packages/repo-doctor/src/links/ops.ts:30-55,86-244`**:
  - `repo-doctor link <path>`: writes `portal:<abs dir>` in root `package.json` `resolutions` (TS) or `{ path = "<rel>", editable = true }` in `[tool.uv.sources]` (Python).
  - `repo-doctor pin <name>`: replaces link with `^<version>` (TS) or `{ git = "<ssh/https url>", tag = "<folder>@<version>", subdirectory = "<subpath>" }` (Python, reading host's `git tag --list <folder>@* --sort=-v:refname` and `git remote get-url origin` in `host.ts:37-100`).
  - `repo-doctor pin --latest`: checks local `~/projects/<repo>` checkouts' `latestTag` and re-pins behind packages.
  - `repo-doctor rename <folder>`: uses `git ls-files -z -co --exclude-standard` (`rename.ts:39-91`) to rename TS packages to `@<scope>/<repo>-<folder>`.
- **`vibes-model/packages/rig-core/pyproject.toml:34`**: Pins `vibes-config = { git = "https://github.com/heygrady/vibes-repo.git", tag = "vibes-config-py@0.1.0", subdirectory = "packages/vibes-config-py" }`.
- **`vibes-repo/packages/flow/src/features/ceremony/pin.ts:93-195`**: Ceremony pins links before gate (`chore(repo): pin ...`), checking `git diff --unified=0 <tag>..HEAD -- <subdirectory>` to refuse unreleased upstream changes, and re-links on `--next`.

---

## 8. Anything else

- **`.gitattributes` & Git LFS**: Absent in all three repos; no `git-lfs` usage. `repo-doctor/src/rules/committed.ts:71` (`git ls-files -z`) enforces a 1 MiB `commit-size` limit.
- **`git archive`**: `vibes-repo/packages/repo-doctor/src/new-repo/copy.ts:14,22` & `create.ts:148-149` use `git archive --format=tar HEAD | tar -x` and `git init -q -b main` + `git remote add origin` when scaffolding repos.
- **`GIT_*` env in scheduler & tests**: `vibes-repo/packages/scheduler/src/vibes_scheduler/environment.py:39-49` injects `GIT_TERMINAL_PROMPT=0`, `GIT_CONFIG_COUNT=1`, `url.git@github.com:.insteadOf=https://github.com/`, and `GIT_SSH_COMMAND` for Slurm builds. `flow/tests/git-env.ts:1-15` scrubs `GIT_*` vars in tests.
- **Tracked-file queries**: `code-rules/src/changed.ts:19-27` (`git merge-base`, `git diff`, `git ls-files`), `code-rules/src/sources.ts:65` (`git ls-files -co --exclude-standard`), `agents-doctor/SKILL.md:24` (`git ls-files '*AGENTS.md' '*CLAUDE.md'`).

---

## Seams

1. **`vibes-package/AGENTS.md` vs actual repo state**: `vibes-package/AGENTS.md:5-9,40-41,100-101,144` states *"No remote yet: nothing is pushed"*, *"No CI runs here"*, and tools are *"linked from `~/projects/vibes-repo`"*, whereas `.git/config` has `origin = https://github.com/heygrady/vibes-package.git`, `.github/workflows/{ci,release}.yml` and `docs/ci.md` exist, `vibes.json` has `push: true, prs: true`, and `package.json` pins published semver ranges (`^0.x.y`).
2. **`gh-repo/SKILL.md:171-173` vs `gh-repo/SKILL.md:115` & `repo-doctor/docs/gh.md:80-83`**: `gh-repo/SKILL.md:171-173` says a GitHub-mode repo *"also requires the CI check"*, whereas `gh-repo/SKILL.md:115` (*"Required check: none"*) and `repo-doctor gh protect --apply` remove `required_status_checks` so `GITHUB_TOKEN` version PRs can merge.
3. **`flow/docs/run.md:157` vs `flow/src/features/finish/done-commit.ts:9-13`**: Docs state the done commit message is `docs(devnotes): RELEASE CEREMONY done <branch>`, whereas code commits `docs(devnotes): mark the <branch> release ceremony done`.
4. **`flow/src/commands/finish.ts:32` vs `flow/src/features/ceremony/ceremony.ts:70`**: `ceremony()` refuses linked worktrees outside GitHub mode, but `vibes-flow finish` calls `finish()` without checking `inLinkedWorktree`, hitting a raw `git switch main` failure in `publish/src/merge.ts:32`.
5. **`publish/src/release-facts.ts:101` vs `packages/flow` hardcoded `"origin"`**: `publish` respects `vibes.json` `publish.remote`, while `flow` hardcodes `"origin"` across `open.ts`, `to-main.ts`, `done-commit.ts`, `pr-step.ts`, `plan.ts`, `ceremony.ts`, `pr.ts`, `stale.ts`, `land-pr.ts`, `finish.ts`, and `land.ts`.
6. **`flow/src/features/branch/open.ts:43-47` vs local-only mode**: `openBranch` unconditionally runs `git fetch -q origin`, `origin/main`, and `git push -q -u origin <name>` without checking `publish.remote === "none"`.
7. **`publish/src/version.ts:88` vs `publish/src/commands/version.ts`**: `applyVersions` supports `options.tag?: boolean`, but the `vibes-publish version` CLI only exposes `--no-commit`, not `--no-tag`.
8. **`agents-doctor/references/template.md:10-11` vs `hot-branch.md:14-17` & `vibes-flow commit`**: Template shows `git push origin main --follow-tags` for backup-only repos, whereas `hot-branch.md` and `vibes-hooks` pre-push forbid pushing to `main` and `vibes-flow commit` pushes `HEAD --follow-tags` on the hot branch.
9. **`commit-everything/SKILL.md:56,117` vs `work-loop/SKILL.md:183`**: `vibes-flow commit --apply` pushes `HEAD --follow-tags` on every commit pass when `vibes.json` opts in, whereas `work-loop/SKILL.md:183` still lists `git push --follow-tags` as Finish step 6.8.
10. **`work-loop/references/github-mode.md:67` vs `work-loop/references/worktree.md:12-16,48-55`**: `github-mode.md:67` says *"never switch, stash, reset or open a worktree"*, while `worktree.md` explicitly allows worktrees in GitHub mode for exceptional changes and portability checks.
11. **`git-hooks/src/hooks.ts:44-48` (`treeKey`) vs `publish/src/hook.ts` (`changesetPass`)**: `post-commit`'s `chore(<folder>): update changeset` commit changes the working tree `treeKey`, causing subsequent groups in the same `vibes-flow commit --apply` pass to miss the `pre-commit` gate cache.
12. **`vibes-repo` vs `vibes-model` / `vibes-package` setup**: `vibes-repo` uses `"workspace:*"` for tools, runs `yarn build` in `ci.yml`, and wires `VIBES_TEST_REPORT` in `vite.config.ts:4-8`; `vibes-model` and `vibes-package` pin published `@heygrady/*` versions, omit `yarn build` in `ci.yml`, and omit `VIBES_TEST_REPORT`.
