# GitHub mode (opt-in)

This reference owns **GitHub mode** for the `work-loop` skill: how a repo opts in, how branches,
PRs, CI, and the release ceremony work on GitHub, and how collaborators and repo settings are
configured. It exists for repos with collaborators, CI that matters, or packages other repos
install; approval, tickets, the log, delegated ceremony, and diagnostics do not change. What
changes is where a branch goes and how the finish lands.

- Read [SKILL.md](../SKILL.md) for the full seven-step work loop.
- Read [hot-branch.md](hot-branch.md) when coordinating on the shared branch or scheduling repo jobs.
- Read [worktree.md](worktree.md) when using an exceptional worktree or running a portability check.
- Read [publish](../../publish/SKILL.md) when versioning or releasing packages.
- Read [gh-repo](../../gh-repo/SKILL.md) when checking GitHub settings, rulesets, or tokens.
- Read [cross-repo](../../cross-repo/SKILL.md) when linking or pinning packages from another repo.

## Opting in and core rules

**Opting in:** `vibes.json` `publish.prs: true` and one line in the repo's `AGENTS.md` saying the
repo is in GitHub mode (for the shared-hot-PR-branch variant: `"GitHub mode, shared hot PR
branch: main only by merged PR (work-loop references/github-mode.md)."`). Without both, the loop
stays local, never opens a PR, and merges its feature-branch hot branch to `main` locally with
`--no-ff` at its release ceremony.

**No review round.** CI green is the merge gate. A human is asked only for a stop-list item, as
everywhere; GitHub mode adds a reviewer for nothing else. A PR is the handoff and the record, not
a request for permission.

## Branches (step 1a)

With `vibes-flow` linked (`yarn vibes-flow --help`), the steps below are commands:

- `status`: where the work stands (read only)
- `branch <type>/<slug> "<what>"`: open or join; opening commits the `BRANCH OPEN` line alone
  (flow's own commit, trailer `Vibes-Flow: open <branch>`) and pushes
- `commit --plan` / `--apply <plan>`: the commit pass
- `hold` / `unhold`: a known snag blocks the merge
- `land`: merge and release in code (the PR on green, the release run when the PR versioned,
  the finish; `finish` is the same in GitHub mode)
- `ceremony`: the release ceremony, ending with `land`

The hand steps stay as the fallback and as the description of what the tool does.

- **`main` is guarded by CI, not a hot branch.** Every change reaches it through a PR from a
  branch `<type>/<slug>` (`feat/options-ingest`). One branch per session or theme; fat PRs are
  fine, spanning tickets and packages.
- **Notes and tickets ride with the next PR.** A ticket filed or a log line goes on the hot branch
  like any change; `main` moves only by merge, and `main` lagging the branch is fine. Never open a
  PR only to update a ticket. If another human needs to know sooner, say so on GitHub.
- **`main` never depends on a link to another repo**: CI and the other humans cannot resolve it.
  Needing a link is a reason for a branch; it merges once the linked package is published and
  pinned ([cross-repo](../../cross-repo/SKILL.md)).
- **Worktrees:** read [worktree.md](worktree.md) when the main checkout is someone else's branch
  (outside the shared-hot-PR-branch variant) or for a portability check.

## Shared hot PR branch

The default above (one branch per session, a worktree when the tree is someone else's) is for repos
where sessions rarely overlap. In a repo where several agents share the main tree, use the shared
hot PR branch instead; the hot-branch rules in [hot-branch.md](hot-branch.md) hold on the PR
branch.

- **One shared feature branch**, `<type>/<slug>` named for the feature that opened it
  (`feat/github-release-workflow`), is checked out **in the main tree**. Its PR is opened at the
  ceremony (or earlier as a draft, if another human wants to watch).
- **Look before you branch.** Run `git branch --show-current` and `git branch --list '*/*'`. If
  the tree is on a feature branch, you are on it: your edits are welcome there, with your own
  ticket and log line, following the shared-branch rules in [hot-branch.md](hot-branch.md). You
  never switch, stash, reset or open a worktree, and you do not open a second branch for your
  edit. The branch name is the feature's, not a claim on the tree; the ticket says what your work
  is.
- **Open and close lines in the log.** Whoever puts the tree on a feature branch logs
  `- BRANCH OPEN: <branch>, <what>, HH:MM; agents commit here, release ceremony announced before merge.`
  so other agents see where they are committing; the ceremony adds its own and done lines.
  `vibes-flow` commits each of these lines at once, alone, with a `Vibes-Flow: <kind> <branch>`
  trailer (open, announce, done, revert-done), so no commit pass has to carry them; by hand,
  commit the line on its own.
- **Cross-repo links stay in use** while developing (`repo-doctor link`; the links verbs and `gh`
  moved from `pkg-doctor`, and `yarn pkg-doctor <command>` runs them until the repo adds
  `@heygrady/repo-doctor`). A `cross-repo-link` warning is only the reminder to pin before the
  merge. Since GitHub is the registry for both languages (GitHub Packages for TS,
  `<folder>@<version>` git tags for Python), a fresh clone or worktree resolves to the pinned
  published versions by default and only gets another checkout's live code when it chooses to
  hot-link.

### Landing past another session's red files

Your commits are ready but the shared branch cannot go green because of another session's
uncommitted work or hot edits (if it is a red test or check you can repair, fix it or hand it to a
subagent first per [triage.md](triage.md)). Never stash, reset or switch the shared tree: land yours from a linked
worktree. `git fetch origin`, `git worktree add <dir> -b <type>/<slug> origin/main`, `git
cherry-pick` your commits there, run `yarn vibes-flow ceremony` in `<dir>` (it lands that branch and
leaves the main tree alone; without `--next` it ends on a detached `origin/main`), then `git
worktree remove <dir>`. Your commits stay on the hot branch and are not reverted: they carry the
same changes, which merge as no-ops when that branch lands (only a later edit to the same lines on
`main` would conflict; merge `origin/main` into the hot branch then). Log it in the ticket
(`landed from a worktree: <PR>`); a helper command may follow if this proves frequent.

## Checks (step 3)

The hooks already run `check` and `test`, which is what CI's first lines run
([toolchain](../../toolchain/SKILL.md), `references/ci.md`, The CI contract). Before the PR, also
run what CI adds where the repo has it: `yarn test:slow`, `yarn build`, `yarn test:e2e`, each
through a delegate when slow ([test-doctor](../../test-doctor/SKILL.md), Tiers).

## The release ceremony

**With `vibes-flow`, one command, all of it in code.** `yarn vibes-flow ceremony [--next
<type>/<slug> "<what>"]` does steps 1, 3, 4 and 5, commits the done line and opens the PR with one push, then lands it in
the same run (`vibes-flow land`): it waits for the PR's CI, merges it with `gh` (a merge commit),
watches the release run when the PR versioned something (CI tags and publishes on the merge), and
finishes on an up-to-date `main` with the branch deleted everywhere (step 7). It hands back only on
red CI, a conflict, a hold, a failed workflow, or a timeout, with the URL; fix the cause and rerun
the same command (from the branch or from `main`): it resumes at the step that stopped. On red CI
the done commit stays on the branch: commit the fix and rerun, and the ceremony pushes it once
(also when commit passes do not push) and waits on that run; after a re-run of the failed job on
GitHub, rerun with nothing new and it pushes nothing, only waits. Every stop
prints the steps as check boxes with the next command on the first open one. The ceremony versions on
the PR without tags (step 4), so the PR shows the exact versions it sets; there is no version PR
([ADR 0004](../../../docs/decisions/0004-lean-ci-one-release-run.md)). (Outside GitHub mode
`vibes-flow ceremony` versions on the branch too, with tags, then goes through to the merge; only a repo that sets `publish.checkpoint` in
`vibes.json`, or a run with `--checkpoint`, stops ready to merge and waits for `--merge`.)

The agent whose work reaches a milestone (a version to hand to a consumer, or the feature done)
starts it. It is a repo job; the steps below are the hand fallback:

1. **Announce** in today's log: `- RELEASE CEREMONY: <branch>, HH:MM, about N min.` Any agent that
   sees an open ceremony line (no done line) reaches a green commit and **holds**: no new edits on
   the branch until the done line. A quick fix to something the ceremony itself needs goes to the
   ceremony's agent as a ticket line. With `vibes-flow`, the running ceremony also holds the
   tree's lock (`.git/vibes-flow-lock.json`; `status` shows it): `commit`, `branch` and a second
   `ceremony` from any other process are refused (`refused (ceremony)`) until it ends, and a
   commit pass waits with `commit --plan --wait`, so the commits hold themselves. The lock guards
   commits and branch moves, not edits: the hold on edits is still this line's.
2. **Board upkeep**, then a **commit pass** (the whole tree, everyone's changes).
3. **Pin** every cross-repo link: `yarn repo-doctor links`, then `yarn repo-doctor pin <name>` for
   each, commit as `chore(repo): pin <name>`. `main` never holds a link; `vibes-publish release`
   refuses a PR branch that does.
4. **Version on the PR, without tags**: `vibes-publish version` writes the bumps, the CHANGELOG
   sections and one `chore(version): <folder>@<version>` commit each; the PR body lists them.
   After the merge, `release.yml` (`vibes-publish ci`, on a CHANGELOG change) tags each on the
   merge commit and publishes ([publish](../../publish/SKILL.md)). `--skip-version` leaves the
   bumps pending for the next ceremony.
5. **PR description** from the template, `yarn check` and `yarn test` green locally.
6. **Land**: `yarn vibes-flow land` (or by hand, the commands under Finish below): wait for the
   PR's checks, merge with a merge commit, watch the release run when the PR versioned,
   switch the tree to the new `main` and pull, delete the branch. Red
   CI: fix the cause on the branch, commit, and run it again (it pushes an unpushed head once
   before it waits, and never pushes an identical one).
7. **Recycle.** The done line, `- RELEASE CEREMONY done: <branch> -> main (PR #N)`, rides in the
   PR: the ceremony's `pr` step commits it before its one push, so CI runs once (`land` run alone
   commits it right before the merge, and reverts it if the merge fails; red CI leaves it in place), and the tree ends on a
   clean new `main`. By hand, commit it on the branch before merging. The next feature branch is
   opened from `main` (`git switch -c <type>/<slug>`) by whoever has the next change; **re-link**
   what is hot (`repo-doctor link`). Agents holding resume on it.

**Merge without asking.** A green PR with no known issues is merged at once, never offered to the
owner as a question; `land` merges it the moment CI is green, the same way. Red CI or a known snag holds it: a `HOLD` line stops `land` before the merge; document it in
the PR and fix it. If the merge step itself is blocked by a permission prompt, say so in one line
with the command and stop.

**Nobody merges by hand; the command merges.** Delegate board upkeep, the commit pass, and
`yarn vibes-flow ceremony`: the owner approved the merges this command drives, so a delegate
runs it end to end, with no checkpoint (outside GitHub mode too, unless the repo opts in with `publish.checkpoint`). In Claude Code's auto mode (one
harness; others may differ) an action is judged against the conversation it runs in, so if the
harness still denies a delegate the merge, the main session reruns the same command: it resumes at
the merge. An allow rule for the command helps outside auto mode.

CI that fails because of something outside the repo (a missing secret) is documented in the PR and
the ticket and does not block holding agents longer than the ceremony.

## Finish (step 6)

Steps 1–5 (docs, test doctor, leftovers, board upkeep, commit pass) run on the branch as usual.
Then, in place of the local merge (6) and the backup push (8):

1. **Push and open the PR, then land it.** `yarn vibes-publish release` pushes and opens or reuses
   the PR from a branch when `publish.prs` is on, and stops; `yarn vibes-flow land` does the rest.
   By hand:

   ```sh
   git push -u origin HEAD && gh pr create --fill   # then write the description
   until [ "$(gh pr checks <n> | wc -l)" -gt 0 ]; do sleep 5; done
   gh pr checks <n> --watch --interval 15 && gh pr merge <n> --merge
   gh run list --commit <merge-sha>                  # watch the release run, if the PR versioned
   ```

   Run a wait in the background; do not switch the tree to `main` until the PR merges, or the
   branch's files seem to vanish.
2. **The description is the handoff**, for someone who has not seen the session: what changed, how
   it was checked, what was decided and on whose word, what is open, and which ticket holds it. Use
   the repo's `.github/pull_request_template.md`; a small PR can be a few lines.
3. **`land` merges the PR** once CI is green, with a merge commit (the atomic commits survive);
   agents merge their own green PRs. Post the link.
4. **CI red:** read the logs and fix the cause. Re-running is almost never the fix.
5. **Worktree, if any:** clean up per [worktree.md](worktree.md).
6. **Releases happen on `main`**: the release workflow runs when a merge changes a CHANGELOG.md and tags and publishes what the PR versioned ([publish](../../publish/SKILL.md)). `land` watches it as part of
   the landing.

## Issues, coordination, and approval

- **The ticket file is the source of truth** for scope, done-when, and log. An issue is optional:
  for a discussion, or to tell another human now. Link it from the ticket (`issue: "#n"`) and close
  it from the PR (`Closes #n`).
- **Saying you are on something is optional and live**: a comment on the issue, or an assignment.
  Nobody claims before starting; agents work under their human's name.
- **Agents may comment on the repo's own issues and PRs** as part of the work (a status, a
  question for the other human, the PR link). Anything on GitHub beyond the repo's own issues and
  PRs (settings, other repos, releases by hand) is still outward-facing.
- **Either human's word clears a stop-list item**, in the chat if need be; quote it in the PR or
  the ticket log.
- **A change that moves what another human relies on** (a contract, what a number means, the
  workflow itself) is recorded where it is made, as an ADR or a contract version
  (`record-decision` skill), and named in the PR's decisions. That makes it visible; it does not
  make it wait.
- **Repo machinery is on the stop list**: CI and release workflows, branch protection, repo
  settings, Actions secrets. Others depend on it.
- **Hooks surface; CI gates the merge.** The commit hooks stay non-blocking (`vibes-hooks.json`
  `block: false`), so a red commit on a branch is reported and fixed before the PR. The merge waits
  for CI green because `land` waits for it on the feature PR, and `main`
  requires `check-test` ([gh-repo](../../gh-repo/SKILL.md), Settings by mode). The ruleset requires a PR and has no bypass actors. A cheap, hard-to-undo check
  (a file too big to commit) may block in its own hook; the commit message does by default (the
  commit-msg hook, strict Conventional Commits).

## Access and repo setup

A private repo in GitHub mode lists what each collaborator needs in its own docs (e.g.
`example-workbench`'s `docs/accounts.md`). The usual set:

- **write** on the repo;
- **access** to vibes-repo (on a user-owned repo that is write: there is no Read role,
  [gh-repo](../../gh-repo/SKILL.md)): the skills and the standing tools are packages pinned from
  GitHub Packages (`repo-create` skill, `references/adopting.md`) and inherit the repo's access; a
  collaborator co-developing them links a checkout of vibes-repo next to the repo;
- **read** on any other private repo whose packages it pins;
- a **classic token** with `read:packages` in `~/.yarnrc.yml` ([toolchain](../../toolchain/SKILL.md));
- for **CI**, a repo secret `HEYGRADY_TOKEN` (a `read:packages` classic token) that the workflow
  uses for installs ([gh-repo](../../gh-repo/SKILL.md)).

### Setting a repo up

- `vibes.json` `publish`: `strategy`, `push: true`, `remote: "origin"`, `prs: true`.
- `.github/workflows/ci.yml` runs the CI contract on PRs only (lean: `toolchain` skill,
  `references/ci.md`); `release.yml` runs `yarn vibes-publish ci` on a push to `main` that changes a
  `CHANGELOG.md` (vibes-repo `packages/publish/docs/ci.md`).
- `.github/pull_request_template.md` with the handoff's sections.
- The "main by PR only" ruleset (no deletion, no force push, PR required with 0 approvals, no
  bypass actors, `check-test` required):
  `yarn repo-doctor gh protect` then `--apply`, standard for
  every GitHub repo. Never bypass it and never merge with `--admin`
  ([gh-repo](../../gh-repo/SKILL.md)). Repo settings: merge commits only, delete branch on merge,
  Actions allowed to create PRs (`yarn repo-doctor gh` proposes each fix).
