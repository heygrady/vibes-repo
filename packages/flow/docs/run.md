# Running vibes-flow

`vibes-flow <command> [options]` (`yarn vibes-flow` in the repo), from anywhere inside a work
tree. `--help` lists the commands, `<command> --help` the options, `--version` prints the package
version (cli-feature skill). The commands are the code half of the work-loop skill's GitHub mode;
the skill says when to run which and what to do at a snag.

Plan and owner's words: `.devnotes/projects/04-vibes-flow/README.md`.

## Commands

| Command                                       | Pass | Does                                                                                          |
| --------------------------------------------- | ---- | --------------------------------------------------------------------------------------------- |
| `status [--json]`                             | 2 (done) | Read only. Branch, open BRANCH OPEN / RELEASE CEREMONY lines, holds, unpushed, dirty paths by group with the open tickets that name them, the done line carried on `main` (expected, not dirt), PR state, links, the open ceremony's check boxes, next step |
| `branch <type>/<slug> "<what>"`               | 3 (done) | Open or join. On a feature branch: says "joined" and stops (never switches). On `main`: cuts from `origin/main`, pushes `-u`, writes BRANCH OPEN |
| `commit --plan` / `commit --apply <plan>`     | 6 (done) | `--plan`: fmt, check, fast tests, then changed paths grouped by package as JSON. `--apply`: one `git commit -- <paths>` per group with the agent's messages (`--message <group>=<message>`, `--trailer`; `--check` only checks them), then push HEAD `--follow-tags` when the repo opts in |
| `finish [--json]`                             | 4 (done) | The scripted tail of the ceremony: gate (`status`'s blockers: PR open-green, no hold, no hot link, clean and pushed tree), `gh pr merge <n> --merge`, switch to `main` and `pull --ff-only`, `git branch -d`, `git push origin --delete`, verify with `git ls-remote --heads`, `git fetch --prune`, then the `RELEASE CEREMONY done` line with the PR number and merge commit. The merge and clean-up come from publish's library (`mergePullRequest`, `deleteMergedBranch`). It merges, so the main session runs it; with a ceremony record open for the branch it refuses (`ceremony-state`) and names `ceremony --merge`, which also runs the release steps and `--next` |
| `log close <branch>`                          | 3 (done) | Write the late done line for a BRANCH OPEN whose branch merged without one. `status` reports these as `stale` with this fix |
| `hold "<snag>"` / `unhold "<snag>"`           | 4 (done) | Write `HOLD:` / `HOLD cleared:` to today's log. An open hold blocks the merge. `unhold` takes the snag text or an unambiguous start of it (case ignored) and writes the full text; none or several matching is `no-hold` with the open holds listed |
| `ceremony [--merge \| --through] [--next <type>/<slug> "<what>"]` | 5 (done) | Writes RELEASE CEREMONY, pins every link, check and tests, versions, opens the PR from the template, waits for CI, then stops at the ready-to-merge checkpoint (exit 0). `--merge`, from the session that holds the owner's approval: merges when green with no hold, deletes the branch locally and on origin and verifies it, switches to `main` and pulls, runs publish's release, cuts the next branch and relinks, writes the done and BRANCH OPEN lines. `--through` runs both halves in one go. Resumable from the step it stopped at |

Built: all of them. Every step prints what
it did and the next step.

## The rules, in code

These are not advice. Each is a typed refusal (`src/features/finish/refusals.ts`) with an id, a
message and a fix; `status` already lists the ones a merge would hit.

1. **Never `--admin`.** No flag, option or environment variable makes flow merge around branch
   protection or a red check (`admin`). Nothing in the package passes `--admin` to `gh`.
2. **Red CI or an open hold blocks the merge** (`red-ci`, `pending-ci`, `hold`, `not-mergeable`).
   A green PR with no hold is merged at once, never offered as a question.
3. **A merged branch is deleted**, locally and on origin, and the deletion is verified
   (`git ls-remote` shows it gone). Deleting a merged branch is policy, not a risk. A failed
   verification is a refusal, not a warning.
4. **Links never land on `main`** (`links`). `ceremony` pins every cross-repo link
   (repo-doctor's `pinMany`) before the merge and links again on the next branch.
5. **Never switch, stash, reset or force-push.** `branch` on a feature branch joins it.
6. **A dirty tree or unpushed commits** stop a ceremony (`dirty-tree`, `unpushed`); `on-main`
   and `no-pr` say where the work should be. `dirty-tree` names each dirty path by commit group and
   the open tickets that claim it (`unclaimed` when none does), so the right agent commits it. A
   ticket claims a path by naming it, or a folder above it of two or more segments
   (`packages/flow`); the most specific claim wins, and a ticket file claims itself.
7. **No LLM in the tool.** Commit messages, PR text beyond the template and snags are the agent's
   judgment; everything between is one command.

A refusal prints one line on stderr, `vibes-flow: refused (<id>): <message>. Fix: <fix>`, and
exits 1.

## The ceremony, step by step

`vibes-flow ceremony [--skip-version] [--next <type>/<slug> "<what>"]` runs steps 1-7 in order,
then stops at the **ready-to-merge checkpoint** (exit 0): the PR is green and nothing is merged.
`vibes-flow ceremony --merge` runs steps 8-10. It belongs to the session that holds the owner's
approval: in an auto mode a subagent cannot inherit it (owner approved the split, 2026-11-09). A
delegate may run the first half and report. `--merge` before the checkpoint is refused
(`ceremony-state`). `--through` runs all ten in one go, for a person or a session that holds the
approval itself. A `--next` given to the first half is kept for the merge.

Each step that succeeds is recorded in `.git/vibes-flow-ceremony.json` (never committed). A
refusal stops it with the record in place; fix the cause and run the same command again: it
resumes at the step that stopped. A record for another branch is refused (`ceremony-state`),
never overwritten.

Every stop prints the progress as check boxes: the checkpoint and the end on stdout, a refusal
or failure on stderr before its message, and `status` while a record is open. The first open
step carries the command that goes on:

```text
[x] announce
[x] clean
[x] pin
[x] gate
[x] version
[x] pr
[x] wait
--- ready to merge (the session that holds the owner's approval runs --merge)
[ ] merge     <- next: yarn vibes-flow ceremony --merge
[ ] release
[ ] next
ready to merge: PR #21 is green. Next, in the session that holds the owner's approval: yarn vibes-flow ceremony --merge
```
(`--no-version` still works, hidden: gunshi reads a `no-` key as the negation of its own
`--version` and printed that flag's help for it.)

Before anything is written, and again on every rerun until the merge, the refusals that need no
network run first: a dirty tree (`dirty-tree`, with the paths) and, on a fresh start, an open
hold (`hold`). A refused start leaves no announce commit and no record.

1. **announce:** the RELEASE CEREMONY line, unless one is open for the branch; committed on its own.
2. **clean:** a dirty tree is refused (`dirty-tree`); the fix is the commit flow.
3. **pin:** every hot link is pinned in one batch (repo-doctor's `pinMany`: all manifests changed first, then one `yarn`, one `uv lock --upgrade-package` for every Python link, one `uv sync --inexact`, since linked tools and packages like rig-core and match-core cannot be installed one at a time) and committed as `chore(repo): pin ...`. In a GitHub-mode repo (`vibes.json` `publish.prs`) the standing links to vibes-repo's tools are hot too (`src/links.ts`): a `portal:` to this machine breaks CI's `yarn install`. Without PRs they stay exempt.
   The same-tag rule: a Python package that another hot link's package depends on (in the same
   host) is pinned at the depending package's tag, so both resolve to one version. Only within one host repo: a tag is never handed across repos.
   Release first: a link whose host folder changed since its tag refuses (`pin-failed`, "Release <repo> first"); manifest link lines (`[tool.uv.sources]` path or git entries, `portal:` resolutions, version ranges) are not code, so the upstream's own pins and relinks never trigger it.
4. **gate:** `yarn check`, then `yarn test`; either failing is `gate-failed` with the output's tail.
5. **version:** on by default: `vibes-publish version` for every package whose changesets compute a bump, so versions iterate at each ceremony (owner, 2026-11-08: "Not a problem"). `--skip-version` skips and prints one line naming the pending packages and their bumps (`version: skipped (pending: flow minor, publish minor; drop --skip-version to version them)`). Versioning runs after the gate, so a gate failure tags nothing and a resume's re-pin is what the tags hold. `--skip-version` makes no new versions; it does not hold back tags: the release still tags any manifest version that has no `<folder>@<version>` tag yet (publish `docs/release.md`), because a version without its tag is a release left undone, whatever set it (decided 2026-11-09).
6. **pr:** push the branch with tags; reuse the open PR or open one. The body is
   `.github/pull_request_template.md` with Summary (the BRANCH OPEN text), Changes (the
   commit subjects), Validation and Artifacts filled; the other sections keep the template's text.
7. **wait:** poll the PR's checks (15 s, up to an hour). Red is `red-ci` naming each failing check's
   URL; a timeout is `ci-timeout`. A repo with workflows gets a few looks for the first check.
   Only checks on the PR's current head count: while GitHub's head is not yet the commit last
   pushed to `origin/<branch>` (`staleHead`), the PR reads as pending and the older run is never
   read, so a fix pushed after a red run is not refused `red-ci`. The wait for the head to catch up
   is bounded like the first-check wait (12 looks), then `ci-timeout`. `finish` and `status` read
   the PR the same way.
8. **finish:** the command above. Its done line is written on `main` and left uncommitted
   (main takes PRs only); `status` reports it as `carried:`, not as dirt.
9. **release:** publish's tail for a merged PR (`releaseAfterMerge`): tag the version commits that
   rode in, push exactly those tags, run the registry step unless a tags workflow does. Each is a
   run or a stated no-op.
10. **next:** with `--next`, cut the branch from `origin/main` (the done line carries over), commit
    the done line and the new BRANCH OPEN together, link the pinned packages again
    (`chore(repo): relink ...`) and push. Without `--next`, it says the done line is uncommitted and
    the next `vibes-flow branch` carries it.

## `commit`

`commit --plan` runs `yarn fmt`, `yarn check`, `yarn test` (red is reported in `gates`, not a
stop), then prints JSON: `{ version, head, gates, slow, groups }`. `slow` names each fast-tier
test that took a second or more, slowest first (`<test>: 1.4 s`), and stderr says how many: a
warning, never red. The test gate asks the runners themselves: pytest through `PYTEST_ADDOPTS`
(`--durations=0 --durations-min=1.0`, added to the caller's), and vitest through
`VIBES_TEST_REPORT`, a temp path the root `vite.config.ts` hands to a `json` reporter beside the
default one (vibes-repo's does; a repo whose config does not gets Python durations only). Groups are the workspace folders, then
skills, kept changesets, `.devnotes` and the root (`repo`), each with a `scope`, a starting
`type`, a header `stub` (`<type>(<scope>): `) and its `paths` (a rename lists both sides). The
commit agent writes the messages on the command line, never in the file:
`commit --apply <plan.json> --message <group>=<message>` (repeatable; `<group>` is the id, or the
scope when only one group has it; an unknown one is a usage error naming the groups) and
`--trailer "<text>"` (added after a blank line to every message that lacks it). `--check` checks
every message (present, conventional, a header of at most 72 characters, naming the length) and
commits nothing. `commit --apply <plan.json>` refuses a group without a conventional message (`plan-invalid`) and
a merge, rebase or cherry-pick in progress (`mid-merge`), then does one `git commit -m <message>
-- <paths>` per group (hooks run), drops paths that have no changes left, reports changed paths the
plan did not know, and pushes HEAD with `--follow-tags` when the repo opts in: `vibes.json`
`publish.push: true` or GitHub mode (`publish.prs: true`), unless `publish.remote: "none"` or
`publish.push: false`; no `vibes.json`, no push. `--push` pushes anyway, `--no-push` skips; the last line says which decided (`pushed HEAD with tags (vibes.json publish.prs (GitHub mode))`, `not pushed (no vibes.json)`, `--push`, `--no-push`); no `origin` is an error after
the commits. A case-only rename on a case-insensitive checkout commits plainly when nothing
outside the group is staged.

## Streams, `--json`, exit codes

- **stdout:** the result. **stderr:** `vibes-flow: <why>`.
- **`--json`:** the same result as one JSON document on stdout, nothing else printed. For
  `status` that is the report (`branch`, `upstream`, `dirty`, `unpushed`, `openBranches`,
  `openCeremonies`, `holds`, `pr`, `reusedBranch`, `links`, `blockers`, `next`).
- **Exit codes:** 0 ok; 1 a refusal (it names its rule and fix) or a failure (not in a git
  repository); 2 usage: no command, an unknown command or flag, an extra argument.

## State: the log lines

State lives in today's `.devnotes/log/<YYYY-MM-DD>.md`, the one record agents already read. The
parser (`src/features/ceremony/log.ts`) looks back over the newest seven day files, because a
branch can stay open for days. Lines are bullets that start with the marker:

| Line                                                                         | Opens or closes                          |
| ---------------------------------------------------------------------------- | ---------------------------------------- |
| `- BRANCH OPEN: <branch>, <what>, HH:MM; agents commit here, ...`             | opens the branch                         |
| `- RELEASE CEREMONY: <branch>, HH:MM, about N min.`                           | opens a ceremony                         |
| `- RELEASE CEREMONY done: <branch> -> main (...)` or `done, HH:MM: <branch>`  | closes the ceremony and the branch's BRANCH OPEN |
| `- HOLD: <snag>, HH:MM`                                                       | opens a hold                             |
| `- HOLD cleared: <snag>`                                                      | closes the hold with the same snag text (case-insensitive) |

Retroactive notes (`BRANCH OPEN (retroactive)`), `waiting` lines and pointer lines to another
repo's log are prose, not state, and are skipped. A later BRANCH OPEN for the same branch opens it
again.

## The PR state machine

From `gh pr view <branch> --json state,mergeable,statusCheckRollup,number,url`:

| State          | Meaning                                                                    |
| -------------- | -------------------------------------------------------------------------- |
| `none`         | no PR for the branch (or `gh` could not answer: the reason is in `error`)  |
| `open-pending` | open, a check is queued or running                                         |
| `open-red`     | open, a check failed, errored, timed out or was cancelled                  |
| `open-green`   | open, every check passed (a PR with no checks counts as passed)            |
| `merged`       | merged. With new commits on the branch past `origin/main`, `reusedBranch` is true: the PR is a previous one on the same branch name |
| `closed`       | closed without merging                                                     |

## Layout and tests

`src/cli.ts` is the stable entry (routes only); `src/commands/` are thin; the sub-domains are
features: `ceremony` (log lines, holds, what is open), `finish` (PR state, refusals, next step).
`branch` (the name validator and open or join) is its own feature; `commit` gets its folder in the pass that builds it.

`branch`: on a feature branch it prints `joined <branch>` and changes nothing (exit 0), even for another name. On `main` it fetches, cuts from `origin/main`, pushes `-u` and writes BRANCH OPEN; modified tracked files carry over and are reported, untracked files are left alone. Names are `<type>/<slug>` with a conventional type; a bad name or missing text is a usage error (2).

`stale`: an open BRANCH OPEN line whose branch has no `origin/<branch>` tracking ref and has a merged PR (`gh pr list --head <b> --state merged`). It reads local tracking refs, so run `git fetch --prune` first for a fresh answer. The current branch is never stale.

Tests drive the code against temp repos with a bare remote and a stub `gh` first on `PATH`
(`tests/fixtures.ts`), no network. Design goals, one per file:

- `tests/features/ceremony/log.test.ts`: the parser reads the line shapes the repos really write
  and skips prose about them; a line written is a line read; the file helpers create today's log
  and keep lines apart.
- `tests/features/finish/pr.test.ts`: the state machine maps gh's JSON to six states; every
  refusal applies for its condition; the next step follows urgency; gh failures never throw.
- `tests/features/branch/open.test.ts`: names are validated; open cuts from `origin/main` and pushes; join never switches; carried files are counted.
- `tests/features/finish/finish.test.ts`: finish merges with `--merge` only and deletes the branch locally and on origin; each gate rule refuses with nothing merged; hold, unhold and log close write their lines.
- `tests/features/ceremony/ceremony.test.ts`: every step runs against temp repos with a bare remote and a stub `gh`; a failing step stops with the record and a rerun resumes at it; red CI names the failing URL; the next branch starts with the done line.
- `tests/features/ceremony/pin.test.ts`: the same-tag rule picks the depending package's tag; one batch and one install for Python links; a refused pin (no remote, no tag) leaves the tree as it was; standing links are hot only with `prs`; an upstream with unreleased code refuses early, its own pin and relink edits do not. `tests/features/finish/pr.test.ts` also covers the stale head.
- `tests/features/commit/commit.test.ts`: groups and scopes; apply commits only a group's paths; the old tools' git edge cases (renames, case-only renames, delete and re-add, symlinks, mode changes, mid-merge).
- `tests/status.test.ts`: the report is right against a real git history and a bare remote, and
  only reads.
- `tests/cli.test.ts`: help, version, exit codes 0, 1 and 2, `--json` is one document.
