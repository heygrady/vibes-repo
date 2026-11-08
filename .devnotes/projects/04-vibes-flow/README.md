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

## The principle: script the ceremony, keep the model for judgment

Owner, 2026-11-08 (on approving the name): "We need to be aware where our skills are chaining
together tools that could be fully scripted without any interference. Once the haiku commit agent
has it ready to commit, the rest of the process can happen automatically. And the skill documents
the rest of the policy for how to handle the edge cases and pitfalls we know about." And: "the
release agent only needs to say they want to release a fully green pr. That should happen 100% on
script with no need for anything, through to being dumped off on a fresh main with all of the
branch retention taken care of. Then the whole thing starts again."

The old `quick` tools tried to keep the model out of the loop or clamp it down. Here, skills
string the tools together, and the model works only where judgment is needed:
- writing commit messages and grouping changes;
- PR text beyond the template;
- snags: a red check, a release warning, an edge case the skill describes.

Everything between those points is one command. A step that an agent drives by hand, with no
judgment in it, is a bug in this tool.

## Incubate, then promote

Owner: "we're after incubating in place and promoting when we understand the domain better ...
we might find that flow's suite of commands is a rolled up promise that's delivered by several
sub-domains. Like the publish commands." So flow is one package with a stable CLI and its
sub-domains as features (the features doctrine, `code-organization`):
- `features/branch`: open, join, BRANCH OPEN;
- `features/commit`: the plan and apply around commit-everything;
- `features/finish`: the PR finish, meaning the gate, merge, branch retention and resync;
- `features/ceremony`: ordering, log lines, holds, resume.

A feature is promoted to its own package once another package needs it or its boundary is clear.
Whether finish should take over `vibes-publish release`'s GitHub stage is the open boundary
question. It waits until pass 4 shows the seam; the dependency graph decides, not a guess now.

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

1. [x] **The spec and the package.** (done 2026-11-08, `feat/flow`)
   - `yarn pkg-doctor new ts-cli packages/flow`.
   - `docs/run.md`, with the commands and policies above as the spec.
   - The log-line parser and writer (`log.ts`), with tests.
2. [x] **`status`.** (done 2026-11-08, `feat/flow`) Read only: git, `gh pr view` through a small `gh` adapter, the log parser,
   `pkg-doctor` links through its library. The PR state machine and the typed refusals land here.
3. [x] **`branch`:** (done 2026-11-08) open or join, BRANCH OPEN, a `<type>/<slug>` validator, push `-u`. Tests on temp
   repos with a bare remote.
4. [x] **The merge gate and the clean-up.** (done 2026-11-08, as `vibes-flow finish`)
   - Pull the merge, delete and resync steps out of publish's `release.ts` into its library
     (publish keeps the stage).
   - flow's gate: green, no hold, no links, never `--admin`.
   - Delete the branch locally and on origin, and verify it's gone.
   - `hold` / `unhold`.
5. [x] **`ceremony`.** (done 2026-11-08)
   - The ordered steps: pin and relink through pkg-doctor's library (with the same-tag rule for
     sibling packages, `261108-standards-pin-same-tag-for-workspace-deps`), version and release
     through publish, the PR body from the template, the next branch.
   - Resumable.
   - Dry run first on a scratch clone of football-scans; the git edge-case tests from the survey.
6. [x] **`commit --plan/--apply`:** (done 2026-11-08) grouping by package (the code-rules workspace map), the fast gate,
   and push. commit-everything changes to "plan, write messages, apply".
7. [x] **Skills and rollout.** (done 2026-11-08, `feat/flow-rollout`)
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
- [x] A merged branch never survives a ceremony (verified on origin, PR #12's ceremony, 2026-11-08).
- [x] The work-loop skill's GitHub mode names the commands, and the policies are in code with tests (2026-11-08).

## Decided

- **The name**, 2026-11-08: "Flow approved". `@heygrady/flow`, bin `vibes-flow`, in vibes-repo for
  now (incubating).
- **The publish boundary:** delayed on purpose (above, "Incubate, then promote").

## The target loop

1. The coding agent runs `vibes-flow branch` (open or join).
2. Work.
3. The commit agent writes messages over `vibes-flow commit --plan` and runs `--apply`.
4. The release agent says release with `vibes-flow ceremony --next <branch>`, and the script takes
   it to a fresh `main` and the next branch.
5. The model is called back only for a red check, a warning or a hold.

## Findings: the publish boundary (pass 4)

`vibes-publish release`'s GitHub stage had the merge, resync and branch delete inline in
`prPath`. The seam was clean: `mergePullRequest(root, pr)` (gh merge `--merge`, switch to main, pull
`--ff-only`) and `deleteMergedBranch(root, branch)` (`branch -d`, `push --delete`, `ls-remote`
verification, `fetch --prune`) now live in publish's `src/merge.ts`, exported, and both
`release` and `vibes-flow finish` call them. Release now also deletes the branch on origin, which
it never did (the "left behind" bug). What stays in publish: version, tags, destinations and the
CI wait. What flow owns: the gate, holds and log lines. So the boundary question
looks like this: publish owns "how a PR merges and a branch is cleaned up" as a library
function; flow owns "whether it may". Flow depends on publish, not the reverse. `release`
still waits for CI itself and flow's `finish` expects a green PR, so a ceremony (pass 5) runs
flow's gate and `finish`, then publish's tag and destination stages; whether `release` should
drop its own PR path afterwards is still the owner's call.
