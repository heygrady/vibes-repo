# Survey: the old `quick` tools and the current hand-driven flow

Read-only study, 2026-11-08. Paths are absolute; "Rust quick" = /Volumes/Archive/projects/quick-commit.

## 1. What exists

| Tool | Where | Language | State | Last date |
| --- | --- | --- | --- | --- |
| Rust `quick` | /Volumes/Archive/projects/quick-commit (9 crates: quick, quick_core, quick_types, provider_git, provider_gh, provider_llm, provider_llm_gemini, provider_agent, provider_agent_toolkit; ~14.9k lines incl. tests) | Rust | Partial, abandoned mid-refactor. 131 commits. Real work 2025-09-13..2025-10-12; one bulk "refactor(...)" batch dated 2026-06-30 (docs/GEMINI.md updates). `.test_results.log` (2025-10-23) shows the commit suite at 14 passed / 7 failed. README (2025-09-16) describes only commit/push/repo init and is stale against the code. | 2025-10-23 (log), commits 2026-06-30 |
| Python `quick` | /Volumes/Archive/projects/_fun/gemini-options-report/quick (main.py, commit.py 319 lines, pr.py 126, branch.py, repo.py, commit_crafter.py, config.py, tests/) | Python (click, Poetry, Gemini via google-genai) | Works, frozen. Embedded in an unrelated options-report repo; superseded by the Rust port. | 2025-09-14 |
| `release-workflow` skill | /Users/heygrady/projects/tone-studio/.claude/skills/release-workflow/ (SKILL.md 148 lines; scripts check-status.js 164, generate-changesets.js 273, merge-and-release.js 476) | Markdown + Node | Works (Phase-gated, "pause between phases"). Squash/rebase merge. | 2026-02-14 |
| `neat-publish` skill | /Users/heygrady/projects/neat-js/.claude/skills/neat-publish/SKILL.md (139 lines) | Markdown | Near-copy of release-workflow with `--rebase --delete-branch`; beachball/changesets variant. | 2026-03-10 |
| `handoff` skill | /Users/heygrady/projects/stock-vibes/.agents/skills/handoff/SKILL.md (35 lines) | Markdown | Works; the checklist form of the merge flow (merge commit, wait for checks to appear, watch, merge). | 2026-11-06 |
| GitHub mode doc | /Users/heygrady/projects/vibes-repo/skills/work-loop/references/github-mode.md | Markdown | Current policy source (shared hot PR branch + ceremony). | 2026-11-08 |
| `vibes-publish` | /Users/heygrady/projects/vibes-repo/packages/publish (src/release.ts, release-facts.ts, links-guard.ts, version.ts, changesets.ts; commands changeset/release/status/version; docs/release.md) | TypeScript | Works. Already automates much of flow 3 (see section 5). | 2026-11-08 |
| `git-hooks` pre-push | /Users/heygrady/projects/vibes-repo/packages/git-hooks/src/pre-push.ts (23 lines) + `protectedBranches` in config.ts | TypeScript | Works; default `protectedBranches: []`, so opt-in per repo. | 2026-11-08 |
| `commit-everything` skill | /Users/heygrady/projects/vibes-repo/skills/commit-everything/SKILL.md | Markdown (run by a Haiku agent) | Works; no push, no PR. | 2026-11-07 |

## 2. Feature catalog

Versions: R = Rust quick, P = Python quick, TS = tone-studio/neat-js skills, VR = vibes-repo today (publish/hooks/skills), SV = stock-vibes handoff.
Flow: C = commit, B = branch, M = merge/release.

| Feature | What it does | How it works | Versions | Flow | Verdict |
| --- | --- | --- | --- | --- | --- |
| LLM commit messages | Writes a conventional message from the diff | P: `commit.py generate_commit_message`, prompt to `gemini-1.5-flash`, diff per file. R: Gemini function-calling `create_conventional_commit` (docs/solutions/0015, 0024), system prompt cached (epic 0013), types in quick_types/conventional_commit.rs | R, P | C | Drop as a default. The owner's flow has agents (Haiku) write messages; a CLI-side LLM adds a key, a dependency and a failure mode. Keep the structured-output shape (type/scope/description/body/breaking) as the validator for agent-written messages |
| Conventional-commit validation | Rejects malformed types | quick_types/conventional_commit.rs; tests builder in quick_core/tests/common/builders | R | C | Adapt: commitlint rules already exist in repos (scope list, subject-case, 72/100 limits); reuse those, not a Rust type |
| Staging rules | `--all` = `git add -A`; interactive picks files; refuses during merge (`.git/MERGE_HEAD`) | R commit/main.rs; porcelain v2 parser (docs/notes/porcelain-v2.md, porcelain-edge-cases.md) handles renames, deletes, case-only renames, symlinks, perms | R (P: simpler status list) | C | Adapt. The porcelain-v2 edge-case list and the matching test names (renamed_file_avoids_pathspec_error, deleted_and_replaced_file, case_only_rename) are the valuable, hard-won part. commit-everything skill already says "commit only your paths: `git add` first, rename/delete need both paths" |
| Per-path commit ("inverse reset") | Stage everything, unstage the other chunks, commit one chunk, repeat | R commit/main.rs: `unstage_files(inverse)`, restore on error | R | C | Drop. Mutates the shared index, which the hot-branch rules forbid; `git commit -m ... -- <paths>` does it without touching others' staging |
| Diff chunking | Splits a diff over 200 KB into per-directory chunks so the LLM can read it | R chunker.rs (`MAX_DIFF_SIZE`, `group_files_by_directory`); P bundles by size | R, P | C | Adapt idea only: "group files by workspace folder" is the commit-by-package rule; do it by `scope` from the package map, not size |
| Commit by package | Atomic commit per workspace | Not in any old tool; only in commit-everything (agent judgment) | VR | C | New (deterministic grouping helper, agent still writes the message) |
| Format, check, fast tests before commit | Gate | Hooks: `yarn vibes-hooks` formats staged, runs check + fast tests (commit-everything steps 2-3). Old tools had none (R `scripts/check.sh`, `test.sh` are for the tool's own repo) | VR | C | Keep as is (git-hooks); the CLI should only call and report |
| Push | Pushes and sets upstream | R push.rs: refuses without `origin`, skips when nothing unpushed (`has_unpushed_commits`), `push_and_set_upstream`; P `git push --set-upstream origin <branch>` | R, P, VR (`git push origin HEAD --follow-tags`) | C | Keep (HEAD push, skip-when-up-to-date, no-remote error); add `--follow-tags` |
| Force push | `--force-with-lease` after squash | R finish/main.rs, P squash | R, P | M | Drop. Merge commits, no squash, nothing rewritten; never force on a shared hot branch |
| Squash branch | `git reset --soft origin/main`, LLM summary commit | R squash/mod.rs; P `squash_branch` (merge-base + soft reset) | R, P, TS (rebase merge) | M | Drop. Owner keeps atomic commits and merges with a merge commit (github-mode.md, "merge commit (the atomic commits survive)") |
| Branch creation | New branch from fresh main; stash dirty work first | P pr.py `create_pr_branch` (checkout main, pull, `checkout -b`, stash push). R: `quick story start` makes `story/<issue>-<slug>` via GitHub issue; R branch.rs parses `type/<n>-<desc>` | R, P, TS | B | Adapt. Keep "from fresh main" and the `<type>/<slug>` parser/validator; drop issue-number coupling (tickets are files here) and the stash (no stashing on the hot branch) |
| Join a shared branch | Detect the tree is already on `<type>/<slug>` and stay | Only prose: github-mode.md "Look before you branch" (`git branch --show-current`, `--list '*/*'`) | VR | B | New (command: "open or join"; refuses to switch/stash/open a second branch) |
| Draft PR on first push | `gh pr create --draft`, title from branch (`Feature: ...`), body `Resolves #n` | R push.rs + provider_gh create_pr(is_draft); `quick ready` = `gh pr ready` | R | B | Adapt. Draft-early is optional in github-mode ("earlier as a draft if another human wants to watch"); title from `<type>/<slug>`; body from the template, not `Resolves #n` |
| PR create from template | `gh pr create --fill` then description | VR release.ts (`gh pr view` or `gh pr create --fill`); the template at `.github/pull_request_template.md` | VR, SV | M | Keep in publish; add "fill template sections from ticket + log" (new, agent-assisted) |
| PR lookup / status | Find PR for branch, show state/CI | R provider_gh `find_pr_for_branch`, `get_pr_status`, `quick status`; P `gh pr view --json state --jq .state` (OPEN/MERGED/CLOSED handling) | R, P, TS (check-status.js, with release/version-PR phases) | B, M | Keep. The P handling of a previous MERGED/CLOSED PR on the same branch, and tone-studio's state machine (no_pr, pr_open, pr_closed, release_in_progress...), are worth porting as `status` |
| Wait for CI | Poll checks until they exist, then watch | SV/VR: `until [ "$(gh pr checks N | wc -l)" -gt 0 ]; do sleep 5; done; gh pr checks N --watch --interval 15`; VR release.ts polls `gh run list` 12x5s; TS merge-and-release.js | VR, SV, TS | M | Keep (already in publish). Not in either `quick`. Needs a timeout and a "no workflows" no-op, which release.ts has |
| Merge | `gh pr merge` | R: `--rebase --delete-branch` (+ squash first); P: `--rebase --delete-branch`; TS `--rebase`; VR/SV `--merge` | all | M | Keep with `--merge` only. Mergeability pre-check (R `FinishError::PrNotMergeable`, `NoPrFound`, `OnMainBranch`) is worth keeping as typed refusals |
| Merge-when-green policy | Merge at once if green and no known snag | Prose only (github-mode.md "Merge without asking") | VR | M | New in code: merge iff all checks pass and no hold marker; never `--admin` (grep: no old tool uses `--admin` either) |
| Branch delete | Remote on merge, local after | R: `--delete-branch` + `delete_local_branch` (after switching to main); P same; VR: `git branch -D` after switching | R, P, VR | M | Keep. Do remote via `git push origin --delete` if `--delete-branch` is not used (hot tree, the branch is checked out so gh cannot delete the local one) |
| Main sync | Switch to main, pull | R `pull_rebase("origin","main")`; P `ensure_main_branch_tracking` + `git pull`; VR `git pull --ff-only <remote> main` | all | M | Keep, ff-only, refuse to proceed if the tree is dirty |
| `sync` branch with main | Rebase the feature branch on main, with an ephemeral stash | R sync.rs + provider_git `stash_ephemeral`/`pop_ephemeral` (ephemeral_stash_tests.rs); P `sync_current_branch` | R, P | B | Drop for the shared tree (no stash, no rebase). Maybe keep a `merge origin/main` option if the branch falls behind |
| Tags | Tag each version commit `<folder>@<version>`, push tags | VR release.ts `tagUntagged`, push of exactly those tags; nothing in old tools | VR | M | Keep in publish |
| Version (changesets) | Apply kept changesets, chore(version) commit | VR version.ts, changesets.ts; TS generate-changesets.js parses commits since branch point | VR, TS | M | Keep in publish. generate-changesets.js is the older form of the post-commit hook that VR already has |
| Release destinations | Registry step | VR `yarn release:destinations`, unless a workflow has a `tags:` trigger | VR | M | Keep in publish |
| Repo init / upstream | `git init`, `gh repo create`, set origin | R repo_init.rs, repo_origin.rs, provider_gh `repo_create`; P repo.py `quick init`/`upstream` | R, P | outside the three flows | Drop here (pkg-doctor `new-repo`, `gh` subcommand exist) |
| Config | API key env, `.env` | R config.rs: `GOOGLE_API_KEY` then `GEMINI_API_KEY`, dotenvy. No config file besides `.quick/epic.json` (committed) and `.quick/stash.json` (ignored) | R, P | all | Drop. VR config is `vibes.json` (`publish.prs`, `push`, `remote`, `strategy`) and `vibes-hooks.json` (`protectedBranches`); reuse them |
| Providers | Git, GH, LLM, agent behind traits with mocks | R provider_git / provider_gh (shells out to `gh`, `QUICK_TEST_GH_PATH` env for a stub) / provider_llm(_gemini); GhClient trait in tests | R | all | Adapt the shape: a thin git/gh runner interface with a stub `gh` on PATH. VR release tests already do this (bare repo remote + stub `gh`) |
| Issues, milestones, epics, stories | Agile hierarchy as GitHub milestones/issues, sub-issue linking (REST, after a GraphQL detour: commits 2025-09-26/27) | R epic.rs, initiative.rs, story/start.rs, provider_gh issue/milestone fns | R | none | Drop. Tickets are files (`.devnotes/tickets/`), issues optional |
| Agents and toolkit | LLM "initiative planner", toolkit tools over git/gh/context | R provider_agent, provider_agent_toolkit, agents/ (epics 0102-0109) | R | none | Drop (unfinished; agents already drive the CLI from outside) |
| TUI | ratatui interactive file select/switch | R crates/quick/src/tui, docs/notes/ratatui.md, next-gen-ui.md, epic 0034 | R | none | Drop |
| Safety: not on main | `finish` refuses on main | R FinishError::OnMainBranch | R, P | M | Keep |
| Safety: clean tree before finish | Refuse uncommitted or unpushed work | P pr.py `finish_pr` checks `has_unstaged_changes`, `has_unpushed_commits`; VR local stage refuses a dirty tree | P, VR | M | Keep |
| Safety: protected branches | Refuse pushes/deletes to main | VR pre-push.ts via `protectedBranches` (default empty) | VR | C, M | Keep; make default-on when `publish.prs: true` |
| Safety: no links on main | Refuse a PR branch with portal:/link: or off-repo uv path | VR links-guard.ts, called by the local stage before push | VR | M | Keep; check it is also hit when the ceremony agent runs `pin` |
| Safety: merge conflict | Refuse commit mid-merge | R commit/main.rs `.git/MERGE_HEAD` | R | C | Keep (one line) |
| Safety: confirm prompts | `--yes`, `--agent`, `--quiet` | R args.rs, commit; P `--yes` | R, P | C | Adapt: no prompts; `--json` and exit codes per the cli-feature skill |

## 3. Gaps (steps nothing automates fully)

1. **Log lines.** `BRANCH OPEN`, `RELEASE CEREMONY: <branch>, HH:MM, about N min.`, the done line, and the hold rule ("any agent that sees an open ceremony line reaches a green commit and holds"). Only prose in github-mode.md; today's log shows agents writing them by hand (/Users/heygrady/projects/_fun/football-scans/.devnotes/log/2026-11-08.md lines 57-62). A command could append the lines and let `status` report an open ceremony.
2. **Ceremony hold as state.** No file or marker an agent can query. Nothing stops edits during the ceremony.
3. **Join/open a shared branch** (look, never switch, never stash). Prose only.
4. **Pin and link.** `pkg-doctor links`, `pin <name>` (one commit per pin, `chore(repo): pin <name>`) and `link` exist in /Users/heygrady/projects/vibes-repo/packages/pkg-doctor/src/commands/{links,pin,link}.ts, but the ceremony calls them by hand. The log at line 62 records a known bug: `link` without `--to` wrote the root and left members pinned.
5. **Version step ordering.** `vibes-publish version` exists; the ceremony order (board upkeep, commit pass, pin, version, check, release) is not enforced.
6. **PR body from the template.** `gh pr create --fill` only; the handoff sections are written by hand.
7. **Merge policy as code.** release.ts uses `gh pr merge --merge` after `gh pr checks --watch`, but "known snag holds the merge" has no representation (no hold marker, no PR label). `--admin` is never used, but nothing refuses it either.
8. **Remote branch delete on a hot tree.** release.ts switches to main and runs `git branch -D`; whether the remote branch is always removed depends on `gh pr merge` flags; worth a verifying step.
9. **Re-link after recycle** and opening the next branch (`git switch -c <type>/<slug>`) is a manual step 7.
10. **Commit flow end-to-end.** commit-everything stops before push by design; the push is another command; no single entry that runs format, check, test, group, commit, push and reports.

## 4. Lessons

- **Scope exploded.** The Rust quick started as "commit + push" (README, 2025-09-16) and by 2025-09-26 had initiatives, epics, stories, sub-issue linking (a GraphQL attempt, reverted to REST two commits later), an agent/toolkit layer and a TUI plan. 111 epics in docs/epics for a ~100-line workflow idea. The README never caught up with the code.
- **Test harness consumed the work.** About 25 of the 111 epics and 31 docs/solutions notes are about tests: serial harness, async serial harness, RAII fixtures, mocking `gh`, mocking the LLM, deterministic stash conflicts. Tests mutate real git repos and call the LLM mock; `.test_results.log` ends with 7 of 21 commit tests red (deleted_file, symbolic_link, flow_success `OperationInterrupted`) and a 133 s run.
- **LLM in the critical path.** Commit messages needed an API key, `.env`, a cached system prompt, function-calling schema hardening (epics 0009, 0013, 0024), and diff chunking at 200 KB. Regressions around deleted files recurred (epics 0020, 0110, 0111; test regression_deleted_file_test.rs). The owner's current answer is an agent writes the message, no tool-side LLM.
- **Wrong merge strategy for today.** Both quicks squash, rebase-merge, and force-push (`--force-with-lease`), built for solo single-branch use. That is incompatible with a shared hot branch, atomic commits and merge commits.
- **Dirty-tree machinery.** Ephemeral stash/pop, inverse reset and `.quick/stash.json` all exist to switch branches under uncommitted work; the shared-tree rules ban exactly that, so they would be dead code.
- **Language hop.** Python (click, Poetry, embedded in a stocks repo, 2025-09-04..14) was ported to Rust within a month; neither was ever installed anywhere else. The tone-studio and neat-js skills (Feb/Mar 2026) copied the *skill + scripts* approach instead and are the ones that kept working.
- **What worked and lasted:** the plain `gh`-wrapping pieces (find PR for branch, merge, delete, pull) and the phase-gated skills; vibes-publish's release (temp repos with a bare remote and a stub `gh`, `tests/release.test.ts`) is the first one that has tests with no LLM or network.
- Inference, not shown in the repo: the tools were never used day to day once agents (Claude Code) wrote the commits; the project's last real code commit is 2025-10-12.

## 5. Fit

Maps onto existing vibes-repo packages:

- **publish** (`vibes-publish release`): already does push, open/reuse PR (`gh pr create --fill`), wait for checks, `gh pr merge --merge`, switch to main, pull, delete branch, tag, push tags, destinations, plus the links guard and the dirty-tree refusal. The survey's main yield is *edges*: typed refusals (not on main, no PR, not mergeable), PR-state handling (previous PR MERGED/CLOSED), the tone-studio status state machine, and mergeable pre-check.
- **git-hooks**: `pre-push` guard and `protectedBranches`; staging/porcelain edge cases would be tests, not new code. Make the guard default-on in PR mode.
- **pkg-doctor** (`links`, `pin`, `link`): the ceremony steps 3 and 7; fix the `link --to` bug and call them from the ceremony command.
- **commit-everything skill**: remains the message-writing, judgment part. A thin helper could produce the package grouping and the `git add`/`git commit -- <paths>` plan.

New (nothing existing):

- Ceremony state: log-line writer (BRANCH OPEN / RELEASE CEREMONY / done), an "is a ceremony open" query that agents poll, and the ordered ceremony runner (board upkeep, commit pass, pin, version, check, release, recycle, re-link).
- Open-or-join branch (look first, never switch/stash).
- PR body from the template filled from tickets and the log.
- Merge-hold marker (known snag), `--admin` refusal as code, and branch-delete verification on origin.
- One `commit` entry that runs format, check, fast tests, groups by package, then pushes with `--follow-tags`.

Suggested home: a subcommand set on the TypeScript side next to `vibes-publish` (gunshi per the cli-feature skill), not a Rust or Python port; the old Rust crates contribute test cases and refusal names, not code.
