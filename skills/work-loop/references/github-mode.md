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
the merge), `finish` (land a PR GitHub merged: resync, delete the branch, release; or merge a green
one), `ceremony` (the release ceremony, ending by arming GitHub auto-merge) and `ceremony --merge`
(the merge and what follows, only when auto-merge could not be armed). The hand steps stay as the fallback and as the description of what
the tool does.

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
- **Tickets ride on the branch.** `main` lagging the branch is fine; if another human needs to
  know sooner, say so on GitHub (below).
- **`main` never depends on a link to another repo**: CI and the other humans cannot resolve
  it. Needing a link is a reason for a branch; it merges once the linked package is published
  and pinned (`cross-repo` skill).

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

**With `vibes-flow`, one command, and GitHub merges.** `yarn vibes-flow ceremony [--next
<type>/<slug> "<what>"]` does steps 1, 3, 4 and 5 and step 6 up to the PR, then **arms GitHub
auto-merge** (`gh pr merge <n> --auto --merge`) and stops (exit 0): GitHub merges with a merge
commit when the required CI check passes. No local CI wait, no merge by hand (owner, 2026-11-09:
"seems smart and removes some ceremony"). Once it has merged, `yarn vibes-flow finish` (or
`ceremony` again, or `vibes-flow branch` for the next work) does the rest: pull `main`, delete the
branch, prune, the done line, the release stages and `--next` (step 7). Red CI after arming:
GitHub does not merge, `vibes-flow status` names the failing check's URL; fix it and push, and
auto-merge stays armed. Every stop (armed, a refusal, `status`) prints the steps as check boxes
with the next command on the first open one. The steps are the hand fallback.

**The fallback.** When auto-merge cannot be armed (`vibes.json` `publish.autoMerge: false`, `main`
requires no status check, or `gh` refuses: the repo has auto-merge off), the ceremony says why and
does what it did before: it waits for green CI, stops at the **ready-to-merge checkpoint**, and
`yarn vibes-flow ceremony --merge`, run by the session that holds the owner's approval, does the
merge and the rest. `--through` runs it all in one go and merges itself, for a session that holds
the approval.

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
4. **Version**, when something is ready to hand out: `yarn vibes-publish version` on the branch
   (the `chore(version)` commits ride in the PR; the tags are made after the merge). `vibes-flow ceremony` does this by default for every package its changesets bump; `--skip-version` skips it and names the pending packages.
5. **PR description** from the template, `yarn check` and `yarn test` green locally.
6. **`yarn vibes-publish release`**: push, open or reuse the PR, wait for its checks, merge with a
   merge commit, switch the tree to the new `main` and pull, delete the branch, tag the merged
   version commits, push the tags and run the registry step (or leave it to a workflow on pushed
   tags). Red CI: fix the cause on the branch and run it again. By hand, the commands under
   Finish below do the same.
7. **Recycle.** The tree is on the new `main`. The ceremony agent logs
   `- RELEASE CEREMONY done: <branch> -> main (<tags>)`, and the next feature branch is opened
   from `main` (`git switch -c <type>/<slug>`) by whoever has the next change; **re-link** what
   is hot (`repo-doctor link`). Agents holding resume on it.

**Merge without asking.** Owner, 2026-11-08: "do not pause merges like that. Trust the system.
Merging is ok. If you are expecting a review or have some snags and red flags to report, then you
know those hold the merge anyway. Don't propose a merge you don't stand behind. And don't hold a
merge that is ready to go with no known issues." So a green PR with no known issues is merged at
once, never offered to the owner as a question; arming auto-merge at once is how the ceremony
does it. Red CI or a known snag holds it: document it in
the PR and fix it. GitHub does not read the log, so a snag found after arming also takes
`gh pr merge <n> --disable-auto` beside its HOLD line (arm again by rerunning the ceremony). If the merge step itself is blocked by a permission prompt, say so in one line
with the command and stop.

**Nobody merges by hand; GitHub merges on green.** Delegate board upkeep, the commit pass and
`yarn vibes-flow ceremony`: the merge itself is GitHub's, and the main session no longer runs
one. On the fallback only, the main session runs the merge: in Claude Code's auto mode (one
harness; others may differ) an action is judged against the conversation it runs in, so a subagent
cannot inherit the owner's approval, and a command that merges the PR is denied to a delegate even
with an allow rule. At the checkpoint, run `yarn vibes-flow ceremony --merge` yourself, in the
conversation that holds the owner's go, at once (Merge without asking, above). An allow rule for
the command helps outside auto mode.

CI that fails because of something outside the repo (a missing secret) is documented in the PR
and the ticket and does not block holding agents longer than the ceremony.

Why the version commits ride in the PR rather than a separate changesets "version packages" PR:
the ceremony already has every other agent holding at a green commit, and one PR is one CI run.
A repo with several humans on `main` may still run the changesets action (`release.md` in
`publish`'s docs); both work.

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

1. **Push and open the PR.** `yarn vibes-publish release` does it from a branch when
   `publish.prs` is on: push, open or reuse the PR, wait for its checks, merge, resync `main`,
   delete the branch (`publish` skill, The stages). By hand:

   ```sh
   git push -u origin HEAD && gh pr create --fill   # then write the description
   gh pr merge <n> --auto --merge                    # GitHub merges on green
   # without auto-merge: wait for the checks, then merge
   until [ "$(gh pr checks <n> | wc -l)" -gt 0 ]; do sleep 5; done
   gh pr checks <n> --watch --interval 15 && gh pr merge <n> --merge
   ```

   Run a wait in the background; do not switch the tree to `main` until the PR merges, or the
   branch's files seem to vanish.
2. **The description is the handoff**, for someone who has not seen the session: what changed,
   how it was checked, what was decided and on whose word, what is open and which ticket holds
   it. Use the repo's `.github/pull_request_template.md`; a small PR can be a few lines.
3. **GitHub merges the PR** once CI is green (auto-merge), with a merge commit (the atomic
   commits survive); without auto-merge, agents merge their own green PRs. Post the link.
4. **CI red:** read the logs and fix the cause. Re-running is almost never the fix.
5. **Worktree, if any:** after the merge, `git worktree remove ../<repo>.<slug>` and
   `git branch -d <type>/<slug>` from the main checkout.
6. **Releases happen on `main`**: the changesets action opens a "version packages" PR from the
   changesets the hooks kept; merging it releases (`publish` skill, GitHub mode). Agents merge
   that PR only when a human says it is time to release.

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
  waits for CI green because `main` requires the CI check (gh-repo skill, Settings by mode): it is
  what makes auto-merge wait, and the ruleset has no bypass actors. A repo whose version PR comes
  from the changesets action requires none: CI never runs on that PR, so the check would block it
  (owner, 2026-11-07: "a guard protecting nothing and blocking the only sane pathway"); there the
  loop's policy gates the merge (Finish). A cheap, hard-to-undo check (a file too big to commit,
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

- `vibes.json` `publish`: `strategy`, `push: true`, `remote: "origin"`, `prs: true` (and
  `autoMerge: false` only to keep the `--merge` checkpoint).
- `.github/workflows/ci.yml` runs the CI contract on PRs and on `main`; `release.yml` is the
  changesets action around `vibes-publish` (vibes-repo `packages/publish/docs/release.md`).
- `.github/pull_request_template.md` with the handoff's sections.
- The "main by PR only" ruleset (no deletion, no force push, PR required with 0 approvals, no
  bypass actors, the CI check required where the repo versions in-branch): `yarn repo-doctor gh
  protect` then `--apply`, standard for every GitHub repo. Never bypass it and never merge with
  `--admin` (gh-repo skill). Repo settings: merge commits only, auto-merge allowed, delete branch
  on merge (`yarn repo-doctor gh` proposes each fix).
