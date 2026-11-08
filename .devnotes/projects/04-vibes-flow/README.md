# 04: vibes-flow, the workflow ceremonies as one command

Track: [workflow](../../tracks/workflow.md). Status: plan, burndown next.

## Why

Owner, 2026-11-08: the merged branch that was left behind because the safety check called its
deletion destructive "is a policy gap. We need to be explicit in the skills and the docs what we
want in this ceremony." And: "This cleanup ceremony should be baked into a command tool ... so
this policy is written in code and in the skill explicitly so it's not a blocker and so it's less
of a token burden to drive this workflow this way." The three flows: the commit flow, the PR
feature-branch flow, and the PR merge and release flow.

Today an agent drives each ceremony by hand: about 15–30 shell calls, each judged by the safety
check on its own. A merge, a branch delete or a push to a protected branch reads as risky out of
context. With the policy in one tool, the owner allows one command once (a
`Bash(yarn vibes-flow:*)` rule), and the tool carries the rules: never `--admin`, red CI or a known
snag holds the merge, merged branches are deleted, links never land on `main`.

## What we rescue

[survey.md](survey.md) covers the owner's earlier `quick` tools (Rust, abandoned mid-refactor
after scope grew to 111 epics; Python, frozen 2025-09) and the skills that kept working
(tone-studio, neat-js, stock-vibes). We keep ideas and tests, not code:

- the PR state machine (no PR, open, checks pending, red, green, merged, closed; a previous merged
  PR on the same branch name) from tone-studio's `check-status.js` and the Python `pr.py`;
- typed refusals from Rust `finish` (on main, no PR, not mergeable, dirty tree, unpushed);
- the git edge cases from Rust `quick`'s commit tests, as tests (renames, case-only renames,
  deleted then re-added, symlinks, mode changes, mid-merge);
- push HEAD, skip when nothing is unpushed, a clear error with no remote, `--follow-tags`;
- the test harness: temp repos with a bare remote and a stub `gh` on PATH (as vibes-publish's
  `release.test.ts` already does).

We drop: LLM-written commit messages (the agent writes them), squash and force-push, stash
handling (the shared tree forbids it), issues, epics, a TUI, repo init. The survey's lesson: the
old tools died of scope. This one stays a thin composer of tools that already work.

## Name and home

- **`packages/flow` in vibes-repo, `@heygrady/flow`, bin `vibes-flow`.** It's a TypeScript CLI
  on the ts-cli standard (gunshi, `cli-feature` skill), published to GitHub Packages like the other
  tools, and linked into customers.
- **Its domain is the workflow ceremony:** the branch, the log lines, the hold state, the order of
  steps and the merge gate. It is the code half of the work-loop skill's GitHub mode.
- **It composes the domains it doesn't own, through their library entry points, never by copying:**
  - publish owns version, tag and release;
  - pkg-doctor owns links, pins and relinks;
  - git-hooks owns the pre-push guard;
  - the commit-everything skill owns writing commit messages.
- **Not in publish:** branch and ceremony state there would be a mixed domain. `vibes-publish
  release` keeps its stages; flow calls them.
- **Not a Rust or Python port.** The old crates give test cases and refusal names.

## Commands (the target)

| Command                                      | Flow    | Does                                                                                                                                                                                                                                                            |
| -------------------------------------------- | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `vibes-flow status [--json]`                 | all     | Read only: the branch, the open BRANCH OPEN / RELEASE CEREMONY lines, holds, the PR state, links, unpushed commits, and the next step                                                                                                                             |
| `vibes-flow branch <type>/<slug> "<what>"`   | branch  | Open or join: on a feature branch it says "joined" and stops (never switches); on `main` it cuts from `origin/main`, pushes `-u` and writes BRANCH OPEN                                                                                                          |
| `vibes-flow commit --plan` / `--apply <plan>`| commit  | `--plan`: fmt, check, fast tests, then the changed paths grouped by package as JSON for the commit agent. `--apply`: one `git commit -- <paths>` per group with the agent's messages, then push HEAD `--follow-tags`                                            |
| `vibes-flow hold "<snag>"` / `unhold`        | release | A known snag, written to the log, that blocks the merge until cleared                                                                                                                                                                                           |
| `vibes-flow ceremony [--next <type>/<slug>]` | release | Writes RELEASE CEREMONY, pins every link, checks and tests, then the PR from the template; waits for CI; merges when green with no hold; deletes the branch locally and on origin and verifies it; switches to main and pulls; runs publish's release (tags, destinations); cuts the next branch and relinks; writes the done and BRANCH OPEN lines. Resumable from the step it stopped at |

Every step prints what it did and the next step. A refusal names its rule and the fix (exit 1),
and usage errors exit 2. State lives in today's log lines, the one record agents already read; a
small parser is the "is a ceremony open" query.

## Burndown

Each pass is a PR to vibes-repo, merged when green (the merge rule), with docs and tests in the
same pass.

1. **The spec and the package.**
   - `yarn pkg-doctor new ts-cli packages/flow`.
   - `docs/run.md`, with the commands and policies above as the spec.
   - The log-line parser and writer (`log.ts`), with tests.
2. **`status`.** Read only: git, `gh pr view` through a small `gh` adapter, the log parser,
   `pkg-doctor` links through its library. The PR state machine and the typed refusals land here.
3. **`branch`:** open or join, BRANCH OPEN, a `<type>/<slug>` validator, push `-u`. Tests on temp
   repos with a bare remote.
4. **The merge gate and the clean-up.**
   - Pull the merge, delete and resync steps out of publish's `release.ts` into its library
     (publish keeps the stage).
   - flow's gate: green, no hold, no links, never `--admin`.
   - Delete the branch locally and on origin, and verify it's gone.
   - `hold` / `unhold`.
5. **`ceremony`.**
   - The ordered steps: pin and relink through pkg-doctor's library (with the same-tag rule for
     sibling packages, `261108-standards-pin-same-tag-for-workspace-deps`), version and release
     through publish, the PR body from the template, the next branch.
   - Resumable.
   - Dry run first on a scratch clone of football-scans; the git edge-case tests from the survey.
6. **`commit --plan/--apply`:** grouping by package (the code-rules workspace map), the fast gate,
   and push. commit-everything changes to "plan, write messages, apply".
7. **Skills and rollout.**
   - github-mode.md and work-loop step 1a/6 say "run `vibes-flow ...`"; the hand steps stay as
     the fallback description.
   - commit-everything uses `--plan/--apply`.
   - Customers link flow and get a `Bash(yarn vibes-flow:*)` allow rule (the owner adds it once
     per repo, or in user settings).
   - Order: football-scans, vibes-model, vibes-package, vibes-repo itself.
8. **Later, its own tickets:** `vibes-flow secrets apply` if the Keychain bin is approved
   (`261108-standards-keychain-secrets-bin`; it may belong to repo-doctor instead), and stock-vibes
   when its GitHub flow is unparked.

## Done when

- [ ] A release ceremony in football-scans is one `vibes-flow ceremony --next <branch>` run, and the
      owner approves no step of it one at a time.
- [ ] A merged branch never survives a ceremony (verified on origin).
- [ ] The work-loop skill's GitHub mode names the commands, and the policies are in code with tests.

## Open (the owner's call; the plan proceeds on the recommendations)

- **The name:** `vibes-flow` (recommended: one verb per flow, named like `vibes-publish` and
  `vibes-hooks`), or `quick` for continuity with the earlier tool.
- **Whether flow should eventually absorb `vibes-publish release`'s GitHub stage** (flow owns PRs,
  publish owns versions and destinations). The recommendation is yes, after pass 4 shows the seam.
