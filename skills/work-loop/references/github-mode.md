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

- **`main` is guarded by CI, not a hot branch.** Every change reaches it through a PR from a
  branch `<type>/<slug>` (`feat/options-ingest`). One branch per session or theme; fat PRs are
  fine, spanning tickets and packages.
- **Notes may skip the PR.** A ticket filed, a log line, nothing else: push it straight to
  `main` if the repo allows it, or let it ride with the next PR. Never open a PR only to update
  a ticket.
- **A worktree when the main checkout is someone else's branch:**
  `git worktree add ../<repo>.<slug> -b <type>/<slug>`, then `yarn`, `uv sync` and
  `yarn vibes-hooks install` there (it sets the hooks for that worktree only). Inside the
  branch the hot-branch rules hold: several agents may share it, so `git add` and `git commit`,
  no switching or stashing.
- **Tickets ride on the branch.** `main` lagging the branch is fine; if another human needs to
  know sooner, say so on GitHub (below).
- **`main` never depends on a link to another repo**: CI and the other humans cannot resolve
  it. Needing a link is a reason for a branch; it merges once the linked package is published
  and pinned (`cross-repo` skill).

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
(`test-tiers` skill).

## Finish (step 6)

Steps 1-4 (docs, test doctor, board upkeep, commit pass) run on the branch as usual. Then, in
place of the local merge (5) and the backup push (7):

1. **Push and open the PR.** `yarn vibes-publish release` does it from a branch when
   `publish.prs` is on: push, open or reuse the PR, wait for its checks, merge, resync `main`,
   delete the branch (`publish` skill, The stages). By hand:

   ```sh
   git push -u origin HEAD && gh pr create --fill   # then write the description
   until [ "$(gh pr checks <n> | wc -l)" -gt 0 ]; do sleep 5; done
   gh pr checks <n> --watch --interval 15 && gh pr merge <n> --merge
   ```

   Run the wait in the background; do not switch the tree to `main` until the PR merges, or the
   branch's files seem to vanish.
2. **The description is the handoff**, for someone who has not seen the session: what changed,
   how it was checked, what was decided and on whose word, what is open and which ticket holds
   it. Use the repo's `.github/pull_request_template.md`; a small PR can be a few lines.
3. **Agents merge their own PRs** once CI is green, with a merge commit (the atomic commits
   survive), and post the link.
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
- **Hooks surface; CI gates by policy.** The commit hooks stay non-blocking (`vibes-hooks.json`
  `block: false`), so a red commit on a branch is reported and fixed before the PR, and the
  merge waits for CI green because the loop says so (Finish), **not because GitHub requires a
  check**. A required status check guards nothing here (both humans can bypass it, and agents
  act as them) and blocks the one PR CI never runs on, the changesets action's version PR
  (owner, 2026-11-07: "a guard protecting nothing and blocking the only sane pathway"). A cheap, hard-to-undo check (a file too big to commit, the commit
  message) may block in its own hook.

## Access for collaborators

A private repo in GitHub mode lists what each collaborator needs in its own docs (stock-vibes:
`docs/accounts.md`, GitHub). The usual set:

- **write** on the repo;
- **read** on vibes-repo, cloned next to the repo: the skills and the standing tools are
  relative links into `../vibes-repo` (`docs/adopting.md`), and the published tools inherit the
  repo's access;
- **read** on any other private repo whose packages it pins;
- a **classic token** with `read:packages` in `~/.yarnrc.yml` (toolchain `references/sharing.md`);
- for **CI**, a repo secret `HEYGRADY_TOKEN` (a `read:packages` classic token) that the
  workflow uses for installs (`gh-repo` skill).

## Setting a repo up

- `vibes.json` `publish`: `strategy`, `push: true`, `remote: "origin"`, `prs: true`.
- `.github/workflows/ci.yml` runs the CI contract on PRs and on `main`; `release.yml` is the
  changesets action around `vibes-publish` (vibes-repo `packages/publish/docs/release.md`).
- `.github/pull_request_template.md` with the handoff's sections.
- A `main` ruleset (no deletion, no force push; no PR rule, no required status checks; gh-repo skill,
  Settings by mode) is a human's step.
