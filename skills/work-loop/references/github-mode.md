# GitHub mode (opt-in)

For repos with collaborators, CI that matters, or published packages. A repo opts in by saying so
in its `AGENTS.md`; without that, the work loop stays local and never touches GitHub. Drafted
from stock-vibes; refined when stock-vibes is rebased on this standard.

What changes in the loop:

- **1a. Branch.** One branch per session or theme, `<type>/<slug>`, in a worktree if the main tree
  is shared. Fat PRs are fine: one PR may span tickets and packages. Ticket edits ride on the
  branch and reach `main` with the PR; `main` lagging is fine. Never open a PR only to update a
  ticket.
- **Live coordination** ("I'm on this", questions, heads-ups between humans) goes on GitHub
  issues or PR comments. The ticket file stays the source of truth for scope and log.
- **3. Checks** also include what CI runs beyond `check` and `test`: `yarn test:slow`,
  `yarn build` and `yarn test:e2e` where the repo has them (the CI contract, toolchain skill, commands).
- **6. Finish** replaces the local merge:
  1. Push and `gh pr create`. The description is the handoff: what changed, how it was checked,
     what was decided (and on whose word), what is open.
  2. Wait for CI in the background; do not switch the tree to `main` until the PR merges.
     ```sh
     until [ "$(gh pr checks <n> | wc -l)" -gt 0 ]; do sleep 5; done
     gh pr checks <n> --watch --interval 15 && gh pr merge <n> --merge
     ```
  3. Merge with a merge commit so the atomic commits survive. Agents merge their own PRs once CI
     is green and post the link.
  4. CI red: read the logs and fix the cause. Re-running is almost never the fix.
  5. **Publish** is the landing ceremony on `main`: the changesets action opens a "version
     packages" PR from the changesets the hooks kept, and merging it releases (the `publish`
     skill, GitHub mode). Agents merge that PR only when the owner says it is time to release.
- **Approval** is unchanged: the stop list in the work loop, plus whatever the team adds (CI and
  release workflows, repo settings). With two or more humans, either one's word clears an item.
