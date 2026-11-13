# GitHub mode (opt-in)

For repos with collaborators, CI that matters, or packages other repos install. The same work
loop, layered: approval, tickets, the log, delegated ceremony and diagnostics do not change.
What changes is where a branch goes and how the finish lands. Refined from stock-vibes (two
humans, 2026-11-07), its first customer.

**Opting in:** `vibes.json` `publish.prs: true` and one line in the repo's `AGENTS.md` saying
the repo is in GitHub mode. Without both, the loop stays local and never opens a PR.

**No review round.** CI green is the merge gate. A human is asked only for a stop-list item, as
everywhere; GitHub mode adds a reviewer for nothing else. A PR is the handoff and the record,
not a request for permission.

## Branches (step 1a)

With `vibes-flow` linked (`yarn vibes-flow --help`), the steps below are commands: `status` (where
the work stands, read only), `branch <type>/<slug> "<what>"` (open or join, BRANCH OPEN line,
push), `commit --plan` / `--apply <plan>` (the commit pass), `hold` / `unhold` (a known snag blocks
the merge), `land` (merge and release in code: the PR on green, the version PR CI opens, publish,
the finish; `finish` is the same in GitHub mode) and `ceremony` (the release ceremony, ending with
`land`). The hand steps stay as the fallback and as the description of what the tool does.

- **`main` is guarded by CI, not a hot branch.** Every change reaches it through a PR from a
  branch `<type>/<slug>` (`feat/options-ingest`). One branch per session or theme; fat PRs are
  fine, spanning tickets and packages.
- **Notes may skip the PR.** A ticket filed, a log line, nothing else: push it straight to
  `main` if the repo allows it, or let it ride with the next PR. Never open a PR only to update
  a ticket.
- **A worktree when the main checkout is someone else's branch (or see the shared hot PR branch below):**
  `git worktree add ../<repo>.<slug> -b <type>/<slug>`, then `yarn`, `uv sync` and
  `yarn vibes-hooks install` there (it sets the hooks for that worktree only). Inside the
  branch the hot-branch rules hold: several agents may share it, so `git add` and `git commit`,
  no switching or stashing.
- **A worktree stays the exception for day-to-day work**, and two cautions come with it. Tags are
  shared by every worktree of a repo: a tag made in one is there in all of them. And `main` is
  checked out in the main tree, so a worktree never switches to it.
- **Landing a branch from its worktree** is a supported path (owner, 2026-11-13). From the
  worktree, `yarn vibes-flow ceremony --next <type>/<slug> "<what>"` (or `land`, once the PR
  exists) works on that worktree's branch only: it versions nothing (CI on `main` does), merges
  the PR, deletes the branch locally and on origin, leaves the main tree and its branch alone,
  and ends the worktree on the new branch cut from the merged `origin/main` (without `--next`, on
  a detached `origin/main`). Its record is the worktree's own. The main tree's hot branch picks up
  `main` at its own next ceremony. Outside GitHub mode the ceremony refuses from a worktree
  (`worktree`), because versioning on the branch makes tags every worktree shares. A ceremony that
  stops leaves no version commits or tags: it refuses a tag that exists before it announces
  (`tags-taken`), and undoes a version step that fails half way. The tool must be current: a
  `^0.x` pin never moves on its own (`repo-doctor links`, `pin --latest`); tecmo's first attempt
  ran flow 0.1.x, which had no GitHub mode.
- **Tickets ride on the branch.** `main` lagging the branch is fine; if another human needs to
  know sooner, say so on GitHub (below).
- **`main` never depends on a link to another repo**: CI and the other humans cannot resolve
  it. Needing a link is a reason for a branch; it merges once the linked package is published
  and pinned (`cross-repo` skill).

### A fresh worktree is the portability check

A worktree has none of the main tree's untracked state (`.local/`, `.archive`, linked packages,
caches, env files). One that installs (`yarn && uv sync`) and passes check, the fast tests and CI
shows the repo runs anywhere, which is the point of the check; it is not a way of working. Sort
what fails by kind, and fix the kind, not the one machine:

- **Hard-coded path**: an absolute path or a home folder in code, config or a test; paths come
  from the storage config, asset records or the registry.
- **Untracked input**: a test or tool reads a file that only the main tree has; a fixture
  belongs in git, or the test is a data audit and not a test.
- **Editable link**: the code imports another checkout through a link (`yarn link`, a portal, a
  path dependency); the pinned published version must resolve alone.
- **Archive walk**: a fast test or check that reads the archive drive or a big local store.
- **Environment**: a missing tool, version or secret that the repo should declare (`.node-version`,
  `.python-version`, the docs) and does not.

The link a hot-linked worktree opts into (above) is the only deliberate exception.

## The shared hot PR branch (the variant for repos where several agents share one tree)

Owner, 2026-11-08: "We should feel comfortable releasing ... follow normal PR process in those
repos. We will have multiple agents active ... Does its work, with proper tickets, commits if it
pleases, and moves on. The agent working on the feature reaches a milestone and starts the
release ceremony. Other agents see that and respect it. It's all fine and we never worry about
blending commits in this way." And: "a fat-PR, hot branch strategy where both are working along
and commits are happening like a hot local branch. Then one agent has a milestone. We pause and
coordinate. Then we do the release ceremony, which recycles the branch and updates main, then
we launch the next PR branch."

The default above (one branch per session, a worktree when the tree is someone else's) is for
repos where sessions rarely overlap. In a repo where several agents share the main tree, use
this instead; the hot-branch rules of the work loop (step 1a) hold on the PR branch.

**Opting in:** `vibes.json` `publish.prs: true` and one line in `AGENTS.md`: "GitHub mode,
shared hot PR branch: `main` only by merged PR (work-loop `references/github-mode.md`)." Without
both, the repo is not in GitHub mode; it still keeps a feature-branch hot branch (the baseline,
work-loop step 1a), merged to `main` locally with `--no-ff` at its release ceremony.

### While the branch is open

- **One shared feature branch**, `<type>/<slug>` named for the feature that opened it
  (`feat/github-release-workflow`), is checked out **in the main tree**. Its PR is opened at the
  ceremony (or earlier as a draft, if another human wants to watch).
- **Look before you branch.** `git branch --show-current` and `git branch --list '*/*'`. If the
  tree is on a feature branch, you are on it: your edits are welcome there, with your own ticket,
  log line and commits (`git add`, `git commit`). You never switch, stash, reset or open a
  worktree, and you do not open a second branch for your edit. The branch name is the feature's,
  not a claim on the tree; the ticket says what your work is.
- **Open and close lines in the log.** Whoever puts the tree on a feature branch logs
  `- BRANCH OPEN: <branch>, <what>, HH:MM; agents commit here, release ceremony announced before merge.`
  so other agents see where they are committing; the ceremony adds its own and done lines.
- **Tickets and notes ride on the branch.** `main` lagging is fine.
- **Cross-repo links stay in use** while developing (`repo-doctor link`, cross-repo skill; the
  links verbs and `gh` moved from pkg-doctor, and `yarn pkg-doctor <command>` runs them until the
  repo adds `@heygrady/repo-doctor`); a
  `cross-repo-link` warning is only the reminder to pin before the merge. Since GitHub is the
  registry for both languages (GitHub Packages for TS, `<folder>@<version>` git tags for
  Python), a fresh clone or worktree resolves to the pinned published versions by default and
  only gets another checkout's live code when it chooses to hot-link (owner, 2026-11-08: "worktrees
  naturally get pinned externals unless they hot link").

### The release ceremony

**With `vibes-flow`, one command, all of it in code.** `yarn vibes-flow ceremony [--next
<type>/<slug> "<what>"]` does steps 1, 3 and 5 and opens the PR, then lands it in the same run
(`vibes-flow land`): it waits for the PR's CI, merges it with `gh` (a merge commit), watches the
release workflow on `main`, merges the version PR that workflow opened, watches the publish, and
finishes on an up-to-date `main` with the branch deleted everywhere (step 7). Owner (2026-11-09):
"the exact same as a local agent babysitting the ceremony but all of it in code instead". It
hands back only on red CI, a conflict, a hold, a failed workflow or a timeout, with the URL; fix
the cause and rerun the same command (from the branch or from `main`): it resumes at the step that
stopped. Every stop prints the steps as check boxes with the next command on the first open one.
The steps are the hand fallback. Nothing versions on the branch: CI on `main` does (step 4).

The agent whose work reaches a milestone (a version to hand to a consumer, or the feature done)
starts it. It is a repo job:

1. **Announce** in today's log: `- RELEASE CEREMONY: <branch>, HH:MM, about N min.` Any agent
   that sees an open ceremony line (no done line) reaches a green commit and **holds**: no new
   edits on the branch until the done line. A quick fix to something the ceremony itself needs
   goes to the ceremony's agent as a ticket line.
2. **Board upkeep**, then a **commit pass** (the whole tree, everyone's changes).
3. **Pin** every cross-repo link: `yarn repo-doctor links`, then `yarn repo-doctor pin <name>` for
   each, commit as `chore(repo): pin <name>`. `main` never holds a link; `vibes-publish release`
   refuses a PR branch that does (e.g. football-scans' ticket
   `261108-release-branch-ci-publishing`, "Links to other repos").
4. **Version in CI**, never on the branch: the changesets the hooks keep ride in the PR, and the
   release workflow on `main` (`vibes-publish ci`) turns them into one version PR after the merge.
   Merging that PR releases: the same workflow tags `<folder>@<version>` and publishes (`publish`
   skill, GitHub mode).
5. **PR description** from the template, `yarn check` and `yarn test` green locally.
6. **Land**: `yarn vibes-flow land` (or by hand, the commands under Finish below): wait for the
   PR's checks, merge with a merge commit, watch the release workflow, merge the version PR it
   opened, watch the publish, switch the tree to the new `main` and pull, delete the branch. Red
   CI: fix the cause on the branch, push, and run it again.
7. **Recycle.** The tree is on the new `main`. The ceremony agent logs
   `- RELEASE CEREMONY done: <branch> -> main (<PR, version PR>)`, and the next feature branch is
   opened from `main` (`git switch -c <type>/<slug>`) by whoever has the next change; **re-link**
   what is hot (`repo-doctor link`). Agents holding resume on it.

**Merge without asking.** Owner, 2026-11-08: "do not pause merges like that. Trust the system.
Merging is ok. If you are expecting a review or have some snags and red flags to report, then you
know those hold the merge anyway. Don't propose a merge you don't stand behind. And don't hold a
merge that is ready to go with no known issues." So a green PR with no known issues is merged at
once, never offered to the owner as a question; `land` merges it the moment CI is green, and
merges the version PR the same way (the owner's five steps, 2026-11-09). Red CI or a
known snag holds it: a HOLD line stops `land` before the merge; document it in the PR and fix it.
If the merge step itself is blocked by a permission prompt, say so in one line with the command
and stop.

**Nobody merges by hand; the command merges.** Delegate board upkeep, the commit pass and `yarn
vibes-flow ceremony`: the owner approved the merges this command drives (2026-11-09), so a
delegate runs it end to end, with no checkpoint for the main session. In Claude Code's auto mode
(one harness; others may differ) an action is judged against the conversation it runs in, so if
the harness still denies a delegate the merge, the main session reruns the same command: it
resumes at the merge. An allow rule for the command helps outside auto mode.

CI that fails because of something outside the repo (a missing secret) is documented in the PR
and the ticket and does not block holding agents longer than the ceremony.

Why CI versions on `main` rather than on the branch (owner, 2026-11-09, replacing the in-branch
versioning): it is the changesets pattern the owner's other repos run (blog, tone-studio), the
bumps are reviewable as their own PR, and the branch carries only its work and its changesets.
Outside GitHub mode `vibes-flow ceremony` still versions on the branch and stops at a `--merge`
checkpoint for the main session.

## Issues and live coordination

- **The ticket file is the source of truth** for scope, done-when and log. An issue is optional:
  for a discussion, or to tell another human now. Link it from the ticket (`issue: "#n"`) and
  close it from the PR (`Closes #n`).
- **Saying you are on something is optional and live**: a comment on the issue, or an
  assignment. Nobody claims before starting; agents work under their human's name.
- **Agents may comment on the repo's own issues and PRs** as part of the work (a status, a
  question for the other human, the PR link). Anything on GitHub beyond the repo's own issues
  and PRs (settings, other repos, releases by hand) is still outward-facing.

## Checks (step 3)

The hooks already run `check` and `test`, which is what CI's first lines run (toolchain skill,
`references/commands.md`, The CI contract). Before the PR, also run what CI adds where the repo
has it: `yarn test:slow`, `yarn build`, `yarn test:e2e`, each through a delegate when slow
(`test-doctor` skill, Tiers).

## Finish (step 6)

Steps 1-5 (docs, test doctor, leftovers, board upkeep, commit pass) run on the branch as usual.
Then, in place of the local merge (6) and the backup push (8):

1. **Push and open the PR, then land it.** `yarn vibes-publish release` pushes and opens or
   reuses the PR from a branch when `publish.prs` is on, and stops; `yarn vibes-flow land` does
   the rest. By hand:

   ```sh
   git push -u origin HEAD && gh pr create --fill   # then write the description
   until [ "$(gh pr checks <n> | wc -l)" -gt 0 ]; do sleep 5; done
   gh pr checks <n> --watch --interval 15 && gh pr merge <n> --merge
   gh run list --commit <merge-sha>                  # watch the release workflow, then
   gh pr list --head chore/version-packages          # merge the version PR it opened
   ```

   Run a wait in the background; do not switch the tree to `main` until the PR merges, or the
   branch's files seem to vanish.
2. **The description is the handoff**, for someone who has not seen the session: what changed,
   how it was checked, what was decided and on whose word, what is open and which ticket holds
   it. Use the repo's `.github/pull_request_template.md`; a small PR can be a few lines.
3. **`land` merges the PR** once CI is green, with a merge commit (the atomic commits survive);
   agents merge their own green PRs. Post the link.
4. **CI red:** read the logs and fix the cause. Re-running is almost never the fix.
5. **Worktree, if any:** after the merge, `git worktree remove ../<repo>.<slug>` and
   `git branch -d <type>/<slug>` from the main checkout.
6. **Releases happen on `main`**: the release workflow opens a version PR from the changesets
   the hooks kept; merging it releases (`publish` skill, GitHub mode). `land` merges it as part of
   the landing (the owner's five steps, 2026-11-09).

## Approval with several humans

- **Either human's word clears a stop-list item**, in the chat if need be; quote it in the PR
  or the ticket log.
- **A change that moves what another human relies on** (a contract, what a number means, the
  workflow itself) is recorded where it is made, as an ADR or a contract version
  (`record-decision` skill), and named in the PR's decisions. That makes it visible; it does not
  make it wait.
- **Repo machinery is on the stop list**: CI and release workflows, branch protection, repo
  settings, Actions secrets. Others depend on it.
- **Hooks surface; CI gates the merge.** The commit hooks stay non-blocking (`vibes-hooks.json`
  `block: false`), so a red commit on a branch is reported and fixed before the PR. The merge
  waits for CI green because `land` waits for it; `main` requires no status check (gh-repo skill,
  Settings by mode): CI never runs on the version PR, so a required check would block it (owner,
  2026-11-07: "a guard protecting nothing and blocking the only sane pathway"). The ruleset still
  requires a PR and has no bypass actors. A cheap, hard-to-undo check (a file too big to commit,
  the commit message) may block in its own hook.

## Access for collaborators

A private repo in GitHub mode lists what each collaborator needs in its own docs (e.g.
stock-vibes' `docs/accounts.md`). The usual set:

- **write** on the repo;
- **access** to vibes-repo (on a user-owned repo that is write: there is no Read role,
  `gh-repo` skill): the skills and the standing tools are packages pinned from GitHub Packages
  (repo-create skill, `references/adopting.md`) and inherit the repo's access; a collaborator
  co-developing them links a checkout of vibes-repo next to the repo;
- **read** on any other private repo whose packages it pins;
- a **classic token** with `read:packages` in `~/.yarnrc.yml` (toolchain `references/sharing.md`);
- for **CI**, a repo secret `HEYGRADY_TOKEN` (a `read:packages` classic token) that the
  workflow uses for installs (`gh-repo` skill).

## Setting a repo up

- `vibes.json` `publish`: `strategy`, `push: true`, `remote: "origin"`, `prs: true`.
- `.github/workflows/ci.yml` runs the CI contract on PRs and on `main`; `release.yml` runs
  `yarn vibes-publish ci` on every push to `main` (vibes-repo `packages/publish/docs/ci.md`; the
  changesets action around `vibes-publish` also works, `release.md` there).
- `.github/pull_request_template.md` with the handoff's sections.
- The "main by PR only" ruleset (no deletion, no force push, PR required with 0 approvals, no
  bypass actors, no required check): `yarn repo-doctor gh protect` then `--apply`, standard for
  every GitHub repo. Never bypass it and never merge with `--admin` (gh-repo skill). Repo
  settings: merge commits only, delete branch on merge, Actions allowed to create PRs (`yarn
  repo-doctor gh` proposes each fix).
