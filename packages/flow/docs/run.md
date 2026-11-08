# Running vibes-flow

`vibes-flow <command> [options]` (`yarn vibes-flow` in the repo), from anywhere inside a work
tree. `--help` lists the commands, `<command> --help` the options, `--version` prints the package
version (cli-feature skill). The commands are the code half of the work-loop skill's GitHub mode;
the skill says when to run which and what to do at a snag.

Plan and owner's words: `.devnotes/projects/04-vibes-flow/README.md`.

## Commands

| Command                                       | Pass | Does                                                                                          |
| --------------------------------------------- | ---- | --------------------------------------------------------------------------------------------- |
| `status [--json]`                             | 2 (done) | Read only. Branch, open BRANCH OPEN / RELEASE CEREMONY lines, holds, unpushed, dirty, PR state, links, next step |
| `branch <type>/<slug> "<what>"`               | 3 (done) | Open or join. On a feature branch: says "joined" and stops (never switches). On `main`: cuts from `origin/main`, pushes `-u`, writes BRANCH OPEN |
| `commit --plan` / `commit --apply <plan>`     | 6    | `--plan`: fmt, check, fast tests, then changed paths grouped by package as JSON. `--apply`: one `git commit -- <paths>` per group with the agent's messages, then push HEAD `--follow-tags` |
| `finish [--json]`                             | 4 (done) | The scripted tail of the ceremony: gate (`status`'s blockers: PR open-green, no hold, no hot link, clean and pushed tree), `gh pr merge <n> --merge`, switch to `main` and `pull --ff-only`, `git branch -d`, `git push origin --delete`, verify with `git ls-remote --heads`, `git fetch --prune`, then the `RELEASE CEREMONY done` line with the PR number and merge commit. The merge and clean-up come from publish's library (`mergePullRequest`, `deleteMergedBranch`) |
| `log close <branch>`                          | 3 (done) | Write the late done line for a BRANCH OPEN whose branch merged without one. `status` reports these as `stale` with this fix |
| `hold "<snag>"` / `unhold "<snag>"`           | 4 (done) | Write `HOLD:` / `HOLD cleared:` to today's log. An open hold blocks the merge                  |
| `ceremony [--next <type>/<slug>]`             | 5    | Writes RELEASE CEREMONY, pins every link, check and tests, opens the PR from the template, waits for CI, merges when green with no hold, deletes the branch locally and on origin and verifies it, switches to `main` and pulls, runs publish's release, cuts the next branch and relinks, writes the done and BRANCH OPEN lines. Resumable from the step it stopped at |

Built: `status`, `branch`, `finish`, `hold`, `unhold`, `log close`. `commit` and `ceremony` are the spec the later passes build to. Every step prints what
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
   (`pkg-doctor`) before the merge and links again on the next branch.
5. **Never switch, stash, reset or force-push.** `branch` on a feature branch joins it.
6. **A dirty tree or unpushed commits** stop a ceremony (`dirty-tree`, `unpushed`); `on-main`
   and `no-pr` say where the work should be.
7. **No LLM in the tool.** Commit messages, PR text beyond the template and snags are the agent's
   judgment; everything between is one command.

A refusal prints one line on stderr, `vibes-flow: refused (<id>): <message>. Fix: <fix>`, and
exits 1.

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
- `tests/status.test.ts`: the report is right against a real git history and a bare remote, and
  only reads.
- `tests/cli.test.ts`: help, version, exit codes 0, 1 and 2, `--json` is one document.
