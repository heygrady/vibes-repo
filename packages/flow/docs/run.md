# Running vibes-flow

`vibes-flow <command> [options]` (`yarn vibes-flow` in the repo), from anywhere inside a work
tree. `--help` lists the commands, `<command> --help` the options, `--version` prints the package
version (cli-feature skill). The commands are the code half of the work-loop skill's GitHub mode;
the skill says when to run which and what to do at a snag.

Plan and owner's words: `.devnotes/projects/04-vibes-flow/README.md`.

## Commands

| Command                                       | Pass | Does                                                                                          |
| --------------------------------------------- | ---- | --------------------------------------------------------------------------------------------- |
| `status [--json]`                             | 2 (done) | Read only. Branch, open BRANCH OPEN / RELEASE CEREMONY lines, holds, unpushed, dirty paths by group with the open tickets that name them (or the `working` declaration for the package), live `working:` declarations, a done line an older vibes-flow left uncommitted on `main` (`carried:`, expected, not dirt), PR state (`merged at <sha>`, a `failing: <url>` line per red check), links, the tree's lock (`lock:`, live or stale), the open ceremony's or landing's check boxes, next step |
| `branch <type>/<slug> "<what>"`               | 3 (done) | Open or join. On a feature branch: says "joined" and stops (never switches). On `main`: cuts from `<remote>/main`, commits the BRANCH OPEN line alone (flow's own commit, below) and pushes `-u`; local-only (below), cuts from the local `main` and fetches and pushes nothing. Refused (`ceremony`) while another process's ceremony holds the tree, and (`branch-open`, naming it) on `main` while another `<type>/<slug>` branch, local or on the remote, carries its own open commit and has not landed (`features/branch/open-elsewhere.ts`; the fetch prunes); `--force` opens a deliberate second branch |
| `commit --plan` / `commit --apply <plan>`     | 6 (done) | `--plan`: fmt, check and fast tests (the gates in the ci env class, recorded as pre-commit's result for that tree), then changed paths grouped by package as JSON; `--paths` / `--paths-from` plan and format only the paths named (a scoped commit), and split a red gate's files inside and outside the scope; a whole-tree plan leaves out the packages declared with `working`. `--apply`: one `git commit -- <paths>` per group with the agent's messages (`--message <group>=<message>`, `--trailer`; `--check` only checks them), then push HEAD `--follow-tags` when the repo opts in. Both refused (`ceremony`) while another process's ceremony holds the tree; `--plan --wait` waits for it, then plans on the branch the tree is on then |
| `land [--json]`                               | 7 (done) | GitHub mode's merge and release, in code (below). Waits for the PR's CI, merges it, watches the one release run when the PR versioned something (CI tags and publishes on the merge commit), then finishes on an up-to-date `main`. Resumable from any step, from the branch or from `main`; check-box progress; hands back only on red CI, a conflict, a hold, a failed workflow or a timeout. On `main` with no landing open it does nothing (there is no version PR to land) |
| `finish [--json]`                             | 4 (done) | In GitHub mode, `land`. Otherwise the scripted tail of a ceremony: gate (`status`'s blockers: PR open-green, no hold, no hot link, nothing unpushed), the `RELEASE CEREMONY done` line committed on the branch and pushed (reverted if the merge fails), `gh pr merge <n> --merge`, `git fetch --prune` (the run's one fetch), switch to `main` carrying uncommitted files (`finish/to-main.ts`, below) and fast-forward it to `origin/main`, `git branch -d`, `git push origin --delete` (which drops the tracking ref), verify with `git ls-remote --heads`; `main` is left clean. A PR already merged is only landed locally. The merge and the switch are flow's own (`mergePr`, `toMain`); the clean-up is publish's `deleteMergedBranch`. Local-only (below): the gate without the PR (no hold, no hot link), the done line committed on the branch (not pushed), `git merge --no-ff` into `main` (`mergeLocal`, carrying uncommitted files as `toMain` does), `git branch -d`. It holds the tree's lock as the ceremony does, so it is refused (`ceremony`) while another process's ceremony or landing runs. It merges, so the main session runs it; with a ceremony record open for the branch it refuses (`ceremony-state`) and names `ceremony --merge` (or, in GitHub mode, `ceremony`) |
| `board [--stdout]`                            | 8 (done) | Writes `.devnotes/board.md` (gitignored in a repo that opts in) from each track's `## Now`, the open and parked tickets' front matter and their `Owner to decide:` log lines. Tracks in the order `.devnotes/README.md` links them, then the rest. Owner and Issue columns appear only when a ticket has them. From stock-vibes' `yarn board` |
| `log close <branch>`                          | 3 (done) | Write the late done line for a BRANCH OPEN whose branch merged without one. `status` reports these as `stale` with this fix |
| `hold "<snag>"` / `unhold "<snag>"`           | 4 (done) | Write `HOLD:` / `HOLD cleared:` to today's log. An open hold blocks the merge. `unhold` takes the snag text or an unambiguous start of it (case ignored) and writes the full text; none or several matching is `no-hold` with the open holds listed |
| `working <package> --for <time> "<who: why>"` / `working <package> --done` | 9 (done) | Declare work in a package (a workspace folder or `skills/<name>`) until a time: writes `WORKING:` to today's log; a rerun renews it, `--done` writes `WORKING done:`, and it lapses by itself at its time. While live, `status` names it beside the package's dirty files and does not count them for the next step, a whole-tree `commit --plan` leaves the package out (its lockfile too), and a ceremony does not refuse to start over them. `repo` and `devnotes` are everyone's and cannot be declared |
| `ceremony [--next <type>/<slug> "<what>"]` (`[--skip-version]` in both modes; outside GitHub mode also `[--checkpoint \| --merge \| --through]`) | 5 (done) | Writes RELEASE CEREMONY, pins every link, check and tests. In GitHub mode it then versions on the branch (no tags), commits the done line and pushes once, opens the PR from the template, lands it (`land`, in the same run) and cuts `--next`. Outside GitHub mode it versions on the branch, waits for CI, merges, cleans up, releases and cuts `--next` in one go (the default; `--through` says so). `--checkpoint`, or `publish.checkpoint` in `vibes.json`, stops at the ready-to-merge checkpoint (exit 0) and `--merge` goes on from it. Resumable from the step it stopped at |

Built: all of them. Every step prints what
it did and the next step.

## The rules, in code

These are not advice. Each is a typed refusal (`src/features/finish/refusals.ts`) with an id, a
message and a fix; `status` already lists the ones a merge would hit.

1. **Never `--admin`.** No flag, option or environment variable makes flow merge around branch
   protection or a red check (`admin`). Nothing in the package passes `--admin` to `gh`.
2. **Red CI or an open hold blocks the merge** (`red-ci`, `pending-ci`, `hold`, `not-mergeable`).
   A green PR with no hold is merged at once, never offered as a question.
   A **draft never merges** (`draft`): `land`, the ceremony and the CI wait refuse it at the first
   look, before any wait or merge, and a resumed landing looks again before it merges.
3. **A merged branch is deleted**, locally and on origin, and the deletion is verified
   (`git ls-remote` shows it gone). Deleting a merged branch is policy, not a risk. A failed
   verification is a refusal, not a warning.
4. **Links never land on `main`** (`links`). `ceremony` pins every cross-repo link
   (repo-doctor's `pinMany`) before the merge and links again on the next branch.
5. **Never switch, stash, reset or force-push.** `branch` on a feature branch joins it.
6. **A dirty tree stops a ceremony's start, unpushed commits its merge** (`dirty-tree`,
   `unpushed`); `on-main` and `no-pr` say where the work should be. `dirty-tree` names each dirty
   path by commit group and the open tickets that claim it (`unclaimed` when none does), so the
   right agent commits it. A ticket claims a path by naming it, or a folder above it of two or more
   segments (`packages/flow`); the most specific claim wins, and a ticket file claims itself. In
   every mode a package declared with `working` does not stop the start (it says
   `working: <package> until HH:MM (<note>)` instead of a claim). Outside GitHub mode the version
   step never writes a dirty file (a declared package's manifest, CHANGELOG or changeset refuses
   `dirty-tree` before the announce) and its undo puts back only what it wrote (rule 8), so a
   declared package's files are never touched. **The merge and the finish do not wait for a clean
   tree**: uncommitted files are not in the merge, and the switch to `main` carries them across
   as `branch` does. The main tree fast-forwards its `main` to `origin/main` first, so the switch
   only meets what others merged since the branch began; git refuses only a dirty file `main`
   changed too, and that is `carry-conflict` after the merge, naming the files, with the tree left
   on the merged branch and nothing lost; the files' owner brings them across and a rerun resumes
   at finish (owner, 2026-12-04: someone else's dirty file is normal, not a stop).
7. **No LLM in the tool.** Commit messages, PR text beyond the template and snags are the agent's
   judgment; everything between is one command.

8. **A linked worktree lands its own branch, and never touches tags it does not own.** In GitHub
   mode the ceremony and `land` run in a worktree on that worktree's branch: they never switch to
   `main` (the main tree holds it) but go to a detached `origin/main` (`finish/to-main.ts`), and
   `--next` (or `branch`) cuts from there when HEAD holds nothing `origin/main` lacks. The records
   are per worktree (`git rev-parse --git-path`). Outside GitHub mode a worktree refuses
   (`worktree`) before anything is read or written. A version the ceremony would tag that already
   has its tag refuses first (`tags-taken`, before the announce), and a version step that fails
   half way is undone, exactly its tags, its commits and the files it wrote (`versionOrUndo`): the
   branch goes back with `reset --soft` and only the step's own paths are restored from the
   start commit, so others' uncommitted files, staged or not, stay as they were (never
   `reset --hard`). Tests:
   `tests/features/ceremony/worktree.test.ts`.

A refusal prints one line on stderr, `vibes-flow: refused (<id>): <message>. Fix: <fix>`, and
exits 1.

## The ceremony, step by step

`vibes-flow ceremony [--next <type>/<slug> "<what>"]`. Which path it takes is the repo's mode:

- **GitHub mode** (`vibes.json` `publish.prs`): steps 1-6 (announce, clean, pin, gate, **version**,
  **pr**), then **land** (`land` below, in the same run, no checkpoint) and **next**. The version
  step runs on the PR branch as it does elsewhere, but writes no tags: one
  `chore(version): <folder>@<version>` commit per bump rides the PR, and CI tags each version on
  the merge commit and publishes (publish `docs/ci.md`, [ADR 0004](../../../docs/decisions/0004-lean-ci-one-release-run.md)).
  The **pr** step commits the `RELEASE CEREMONY done` line before its single push, so the PR's CI
  runs once, on its final head: the line says `(by PR)` when the PR is not open yet and `(PR #N)`
  when it is. Owner (2026-11-09): "the exact same as a local agent
  babysitting the ceremony but all of it in code instead"; the merges this command drives are
  approved, so a delegate may run it end to end.
- **Outside GitHub mode**: steps 1-6 (with **version**), the CI **wait**, then the
  **finish**, **release** and **next**, in one go. With a remote, the **pr** step commits the done
  line before its push exactly as in GitHub mode, so the PR's CI runs once, on the head the
  **wait** waits for and the **finish** merges; the finish finds that commit at HEAD and pushes
  nothing new (through flow 0.24.0 the done line came after the PR opened and CI ran twice:
  vibes-repo-example PR #9). This is the
  default (owner, 2026-12-04: the stop for `--merge` on every landing "is not necessary"). The
  checkpoint is opt-in: `--checkpoint` stops once, `publish.checkpoint: true` in `vibes.json`
  stops every run, for a repo whose owner approves each merge (it exits 0 ready to merge;
  `vibes-flow ceremony --merge` goes on from there). `--merge` without a checkpoint just goes
  through; `--through` is the default spelled out and overrides `publish.checkpoint`. `--skip-version` skips the version
  step and names the pending packages (in GitHub mode too: they stay pending on `main` for the
  next ceremony). In GitHub mode `--checkpoint`, `--merge` and `--through` do nothing (said in one line).
- **Local-only** (`vibes.json` `publish.remote: "none"`, or a repo not in GitHub mode whose git
  has no remote by that name; `git.ts` `localOnly`): the path outside GitHub mode, with
  no third mode. **pr** and **wait** are no-ops, said and ticked (no PR, no CI: the gate ran
  here); the same default and opt-in checkpoint (`--checkpoint`, `--merge`, `--through`); **finish** is a local
  `git merge --no-ff` into `main` with the done line (`RELEASE CEREMONY done: <branch> -> main
  (local merge)`) committed on the branch first, then `git branch -d`; **release** is publish's
  tail, whose GitHub stage is a no-op (the version step's tags are already on the merged
  commits); **next** cuts from the local `main`. Nothing is fetched or pushed anywhere. Where
  the code reads a remote it asks `flowRemote` / `configuredRemote` (`git.ts`), never `"origin"`.
  A GitHub-mode repo is never local-only (its `main` moves only by a merged PR): with its remote
  missing, `branch`, `ceremony` and `finish` refuse (`no-remote`) before anything is written,
  naming the fix: add the remote, or set `publish.remote: "none"` and leave GitHub mode.

**The lock.** While it runs, the ceremony (and `land`) holds the tree's lock,
`vibes-flow-lock.json` in the worktree's own git dir (`git rev-parse --git-path`; never committed):
the command, the branch, the pid, the host and the start. It is taken before anything is read or
written and released when the process ends, done or refused; inside a ceremony, `land` and the
`--next` branch run under the ceremony's lock. While another live process holds it, `commit
--plan`, `commit --apply`, `branch` and a second `ceremony` or `land` are refused:
`refused (ceremony): RELEASE CEREMONY <branch> since HH:MM; your changes are safe uncommitted`.
`commit --plan --wait` waits instead (a look every 5 s; no clock of its own, the holder's
bounded waits bound it) and then plans on the branch the tree is on by then. The holder is a
process, not a session: an agent's own commit pass in a second process during its ceremony is
refused like anyone's. A lock whose process is gone (killed, crashed) is stale: `status` reports it
and the next command that checks it clears it and says so. One lock per worktree: a ceremony in
the main tree blocks only the main tree, never a linked worktree on another branch (git keeps a
branch in one worktree at a time). The RELEASE CEREMONY log line stays the signal for edits, which
no lock can see (work-loop `references/github-mode.md`).

A `--next` given to the first run is kept for the rest. Each step that succeeds is recorded in
`.git/vibes-flow-ceremony.json` (never committed); the landing keeps its own record
(`.git/vibes-flow-land.json`). A refusal stops with the records in place; fix the cause and run
the same command again: it resumes at the step that stopped. A record for another branch is
refused (`ceremony-state`), never overwritten, unless that ceremony already landed (its PR is
merged and its branch is gone here): then the record is cleared and the run says so.

Every stop prints the progress as check boxes: the stop and the end on stderr, a refusal or
failure on stderr before its message, and `status` while a record is open. The first open step
carries the command that goes on. GitHub mode, handed back while landing:

```text
[x] announce
[x] clean
[x] pin
[x] gate
[x] version
[x] pr
--- lands on green: merge, then CI tags and publishes what the PR versioned
[x] ci
[x] merge
[ ] release   <- next: yarn vibes-flow ceremony
[ ] finish
[ ] next
vibes-flow: refused (workflow-failed): a workflow run on main failed (...) (the workflows on 3f2a1c9: Release: https://github.com/o/r/actions/runs/7)
```

Outside GitHub mode, at its opt-in checkpoint (`--checkpoint` or `publish.checkpoint`):

```text
[x] pr
[x] wait
--- ready to merge (this repo asks for a checkpoint: publish.checkpoint; --merge goes on)
[ ] merge     <- next: yarn vibes-flow ceremony --merge
[ ] release
[ ] next
ready to merge: PR #21 is green; stopped here because this repo asks for a checkpoint (publish.checkpoint) or --checkpoint was given. To go on: yarn vibes-flow ceremony --merge
```
(`--no-version` still works, hidden: gunshi reads a `no-` key as the negation of its own
`--version` and printed that flag's help for it.)

Before anything is written, and again on every rerun until the merge, the refusals that need no
network run first: a dirty tree (`dirty-tree`, with the paths) and, on a fresh start, an open
hold (`hold`). A refused start leaves no announce commit and no record.

1. **announce:** the RELEASE CEREMONY line, unless one is open for the branch; flow's own commit (below).
2. **clean:** a dirty tree is refused (`dirty-tree`); the fix is the commit flow.
3. **pin:** every hot link is pinned in one batch (repo-doctor's `pinMany`: all manifests changed first, then one `yarn`, one `uv lock --upgrade-package` for every Python link, one `uv sync --inexact`, since linked tools and packages like rig-core and match-core cannot be installed one at a time) and committed as `chore(repo): pin ...`. In a GitHub-mode repo (`vibes.json` `publish.prs`) the standing links to vibes-repo's tools are hot too (`src/links.ts`): a `portal:` to this machine breaks CI's `yarn install`. Without PRs they stay exempt.
   The same-tag rule: a Python package that another hot link's package depends on (in the same
   host) is pinned at the depending package's tag, so both resolve to one version. Only within one host repo: a tag is never handed across repos.
   Release first: a link whose host folder changed since its tag refuses (`pin-failed`, "Release <repo> first"); manifest link lines (`[tool.uv.sources]` path or git entries, `portal:` resolutions, version ranges) are not code, so the upstream's own pins and relinks never trigger it.
4. **gate:** `yarn check`, then `yarn test`; either failing is `gate-failed` with the output's tail, led by the failing tests it names (`failingTests`).
5. **version** (outside GitHub mode): on by default: `vibes-publish version` for every package whose commits since its tag compute a bump (or that has an override in `.changeset/`), so versions iterate at each ceremony (owner, 2026-11-08: "Not a problem"). `--skip-version` skips and prints one line naming the pending packages and their bumps (`version: skipped (pending: flow minor, publish minor; drop --skip-version to version them)`). Versioning runs after the gate, so a gate failure tags nothing and a resume's re-pin is what the tags hold. `--skip-version` makes no new versions; it does not hold back tags: the release still tags any manifest version that has no `<folder>@<version>` tag yet (publish `docs/release.md`), because a version without its tag is a release left undone, whatever set it (decided 2026-11-09).
6. **pr:** push the branch with tags; reuse the open PR or open one. The body is
   `.github/pull_request_template.md` with Summary (the BRANCH OPEN text), Changes (the
   commit subjects), Validation and Artifacts filled, and **Pending versions** (`vibes-publish status`, so the plan shows on the PR in place of kept changeset files; [ADR 0003](../../../docs/decisions/0003-versions-from-git-history.md)); the other sections keep the template's text.
7. **land** (GitHub mode): `land`, below, for the PR the ceremony opened.
   **wait** (outside GitHub mode): poll the PR's checks (15 s, up to an hour). Red is `red-ci`
   naming each failing check's URL; a timeout is `ci-timeout`. A repo with workflows gets a few
   looks for the first check. Only checks on the PR's current head count: while GitHub's head is
   not yet the commit last pushed to `origin/<branch>` (`staleHead`), the PR reads as pending and
   the older run is never read, so a fix pushed after a red run is not refused `red-ci`. The wait
   for the head to catch up is bounded like the first-check wait (12 looks), then `ci-timeout`.
   `land`, `finish` and `status` read the PR the same way. Before the wait the branch is brought
   to one head with its remote (`syncBranch`, below): a fix committed since a red run is pushed
   once, a fix someone else pushed is fast-forwarded to, and an identical head is never pushed.
8. **finish** (outside GitHub mode, the `--merge` half): the `finish` command's merge above, with
   the done line in the PR (below).
9. **release** (outside GitHub mode): publish's tail for a merged PR (`releaseAfterMerge`): tag
   the version commits that rode in, push exactly those tags, run the registry step unless a tags
   workflow does. Each is a run or a stated no-op.
10. **next:** with `--next`, open the branch as `branch` does (its BRANCH OPEN committed first), link the pinned packages again (`chore(repo): relink ...`) and
    push. Without `--next`, the tree is a clean `main`.

**The done line goes in the PR.** In every mode with a remote the ceremony's `pr` step commits it
before its single push, so the PR's CI runs once, on the final head; the line says `(by PR)` when the PR is
not open yet and `(PR #N)` when it is. `land` (or `finish`) finds that commit on the branch
(`doneCommitInPlace`: the newest done commit since `main`, at HEAD or under fixes committed on top
of it, unless a `revert-done` came after it) and writes no second one. A `(by PR)` line is left
as it is: it was pushed with the PR's first head, so rewriting it would be a new commit and a new
CI run, and the PR links it anyway. Then the branch and its remote are brought to one head
(`syncBranch`, `finish/sync.ts`): the remote's head is asked with `ls-remote`; the same head is
not pushed again (a push starts a run, and cancels a re-run of a failed job in progress); a branch
ahead (a fix committed after red CI, or a repo with `publish.push: false`) is pushed once, never
forced; a branch behind (a fix someone else pushed) is fetched and fast-forwarded; a branch that
diverged is `unpushed`, to pull by hand. Run alone, `land` (and `finish`) commit it right before
the merge, after the gate: the ceremony appends `- RELEASE CEREMONY done: <branch> -> main (PR #N). No feature
branch open.` to the operator's day log (`<date>.md`, or `<date>-<login>.md` per person), commits
it alone on the branch (flow's own commit, below), pushes (never forced), waits for the PR's
checks on that head (`waitForChecks`) and merges. It names the PR, not the merge commit: that is not
known yet, and the PR links it. The push starts CI on the new head, and a required check on `main`
(repo-doctor `gh protect`) holds the merge until that run is green: so `land` pushes the done line
before its CI wait (one run, on the final head; the push cancels the older one), and the merge's
own wait is then a single read. Right after the push GitHub may still answer for the old head, then
recompute mergeability, and a merge in that window is refused ("not mergeable", "Base branch was
modified"); so the merge first waits until the PR's head is the pushed commit and `mergeable` is
not `UNKNOWN` (`waitSettled`), then retries those two refusals only (`mergeRetrying`), each
bounded at 60 s.
A failed merge (GitHub does not show the PR merged) reverts the commit on
the branch and pushes the revert, so the log claims no merge that did not happen, then stops as
before; a rerun commits the line again. **Red CI does not revert it** (`red-ci` or `ci-timeout`
from a CI wait, `isCiRefusal`): a red PR never merges, so the line on the unmerged branch claims
nothing, and an abandoned PR is closed by the finish. The refusal says to commit the fix and
rerun. Through flow 0.24.3 the red path reverted too, and each resume committed the line again: a
`mark ... done` / `revert ... done line` pair per attempt, each push a new CI run that cancelled a
`gh run rerun` in progress (tecmo-super-bowl PR #9, football-scans PR #18, 2026-12-06). After the merge nothing is written: `main` is clean (`src/features/finish/done-commit.ts`).
A PR merged elsewhere (by hand on GitHub) has no done line: `finish` says so, and `log close`
writes it on the next branch. Logs from vibes-flow before 2026-12-03 may still hold a done line
left uncommitted on `main`: `status` reports it as `carried:` and the next `vibes-flow branch`
takes it along.

**Flow's own commits.** Every log line flow writes for a step is committed at once, alone, and
marked with a `Vibes-Flow: <kind> <branch>` trailer (`src/features/ceremony/own-commit.ts`):

| Kind          | Subject (for people; never matched)                                     |
| ------------- | ----------------------------------------------------------------------- |
| `open`        | `docs(devnotes): open <branch>` (`branch`, the ceremony's `--next`)     |
| `announce`    | `docs(devnotes): announce the <branch> release ceremony`                |
| `done`        | `docs(devnotes): mark the <branch> release ceremony done`               |
| `revert-done` | `docs(devnotes): revert the <branch> release ceremony done line`        |

A subject that would pass the commit check's 100-character header drops the branch name; the
trailer still names it. Flow finds its done commit by the trailer (`isDoneCommit`), and still by
the subjects older flows wrote (`RELEASE CEREMONY done <branch>`, the subject with the branch, and
0.16.0's short `mark the release ceremony done`).

The commit holds the day file as `HEAD` has it plus flow's one line, built in a private index: if
other sessions left lines uncommitted in the same day file, they stay uncommitted in the working
tree, theirs for their own pass, and nothing else staged rides along. Committing the whole file
would sweep half-written lines from another session into flow's commit under flow's subject and
take them from that session's scoped pass. After the commit the day file is unstaged (the real
index matches `HEAD`), so the others' lines show as their unstaged edits.

## `land`: merge and release in code (GitHub mode)

`vibes-flow land`, from the feature branch (or `main`, to resume). The owner's five steps
(2026-11-09): normal PR workflow; when the PR is ready `gh` merges it; CI on `main` releases;
branch finishing leaves an up-to-date `main` with branches cleaned up. The version PR that sat
between them is gone ([ADR 0004](../../../docs/decisions/0004-lean-ci-one-release-run.md)): the
ceremony versioned on the PR. tone-studio's `release-workflow` skill (`merge-and-release.js`) is the model; this is it with
the policy in code. Each step prints its check box as it finishes (`[x] ci: checks green on PR
#43`), and every stop prints all four.

1. **ci:** on the branch, the merge gate (below; unpushed commits are no refusal here, the step
   pushes them), then the done line (already committed and pushed by the ceremony's `pr` step,
   which `land` finds on the branch; committed here when `land` runs alone), the branch in step
   with its remote (`syncBranch`: one push when ahead, none when not), then the CI wait above
   (`finish/wait.ts`) on that head. Red is `red-ci` with each failing check's URL; red or a
   timeout leaves the done commit in place, and the refusal says to commit the fix and rerun. The
   resume pushes the fix once and waits on its run; with nothing new it pushes nothing and waits
   on the head's runs as they are (a re-run of the failed job included);
   a draft PR is `draft` before this step, and on a resume before the merge.
2. **merge:** the merge gate first (an open hold, a hot link, and on the branch unpushed commits; a PR GitHub says conflicts is `not-mergeable`: `blockers` in
   `finish/next-step.ts`), then the done line in the PR (pushed by the ci step, or committed and pushed again) (above; the merge
   runs from the branch, else `ceremony-state`), then its checks green (a resume after a refused merge waits for the new run), then `gh pr merge <n> --merge`, then
   `gh pr view <n>` for the merge commit. A failed merge reverts the done commit. A PR already
   merged (on GitHub, by hand) is read, not merged again.
3. **release:** read on the branch before the merge: when the PR's diff against `origin/main`
   changes a `CHANGELOG.md` (it versioned something), the landing records `versioned` and watches
   the `release.yml` run on the merge commit (`gh run list --workflow release.yml
   --commit <sha>`, 15 s looks, up to 30 minutes). It must appear within 3 minutes, or the
   landing hands back with `ci-timeout` (the workflow never started); then it must finish green:
   it tags each untagged version on the merge commit, publishes and makes the GitHub Releases. A
   run cancelled because a newer run of the workflow on `main` queued (its concurrency
   group) is **superseded** when that newer run succeeds, since it saw a `main` holding this
   commit; while the newer run goes, the watch waits. Any other failure, or a cancel with no
   newer success, is `workflow-failed` with the run's URL. Otherwise (no CHANGELOG change, or no
   `.github/workflows/release.yml`) the box says "nothing versioned: no release run to watch
   (release.yml runs on a CHANGELOG change)". `main`'s CI is not waited for: it does not run
   there.
4. **finish:** `src/features/finish/land.ts`: one `fetch --prune`, switch to `main` carrying
   uncommitted files (rule 6; `carry-conflict` where git will not), fast-forward it to
   `origin/main` (`merge --ff-only`, no second fetch), `git branch -d`, delete on origin if GitHub
   left it, verify; a tracking ref GitHub's own delete left behind is pruned. Nothing is written: the done
   line came in with the PR, and the merge commit is in the command's output.

Each step is recorded in `.git/vibes-flow-land.json` as it succeeds; a refusal stops with the
record in place and the rerun resumes, from the branch or from `main` (the tree may be moved by
hand meanwhile). On `main` with no record there is `nothing to land`. The decisions are pure and tested apart from `gh`: `releaseVerdict`
(`src/features/land/steps.ts`); the `gh` calls are `src/features/land/github.ts`.

## `commit`

`commit --plan` runs `yarn fmt`, `yarn check`, `yarn test` (red is reported in `gates`, not a
stop; check and test run in the ci env class, `VIBES_ENV=ci`, and are recorded as pre-commit's
result for that tree through git-hooks `recordGates`, so `--apply`'s commits do not run the
gates again while the tree is unchanged, and a multi-group `--apply` runs them at most once; only
when the plan ran every gate the hook config names, matched by command, within its time budget,
with each gate named on stderr as it starts and ends, and stopped with all it started after 4 minutes
in a scoped plan (two gates fit a relay's ten-minute shell call) or 20 in a whole-tree one: a stopped
gate is red, says so in `output`, and is not recorded for pre-commit),
then prints JSON: `{ version, head, gates, slow, groups }`, alone on stdout: while the plan is made, anything in-process writes to stdout goes to stderr (`stdoutToStderr`), and the gates' output is captured. `slow` names each fast-tier
test that took a second or more, slowest first (`<test>: 1.4 s`), and stderr says how many: a
warning, never red. The test gate asks the runners themselves: pytest through `PYTEST_ADDOPTS`
(`--durations=0 --durations-min=1.0`, added to the caller's), and vitest through
`VIBES_TEST_REPORT`, a temp path the root `vite.config.ts` hands to a `json` reporter beside the
default one (vibes-repo's does; a repo whose config does not gets Python durations only). Groups are the workspace folders, then
skills, `.devnotes` and the root (`repo`), each with a `scope`, a starting
`type`, a header `stub` (`<type>(<scope>): `) and its `paths` (a rename lists both sides, and a rename across packages is one group, the
destination's, typed `refactor`, so git keeps the rename; a plain deletion stays with the folder it
left). New files under a workspace that an ignore rule hides (git's `ls-files -o -i --exclude-standard`
and `check-ignore -v`; build output and caches left out) are in `ignored` (`{ path, rule }`) and a
stderr line: git will not commit them. A
lockfile goes with the one workspace whose manifest changed beside it (else `repo`). A group whose
paths are all deletions carries `deletesOnly: true` and starts as `refactor`; `--apply` refuses a
`feat` or "add" header on it. The
commit agent writes the messages on the command line, never in the file:
`commit --apply <plan.json> --message <group>=<message>` (repeatable; `<group>` is the id, or the
scope when only one group has it; an unknown one is a usage error naming the groups) and
`--trailer "<text>"` (added after a blank line to every message that lacks it). `--check` checks
every message (present, conventional, a header of at most 100 characters, naming the length) and
commits nothing. `commit --apply <plan.json>` refuses a group without a conventional message (`plan-invalid`) and
a merge, rebase or cherry-pick in progress (`mid-merge`), then does one `git commit -m <message>
-- <paths>` per group (hooks run), drops paths that have no changes left, reports changed paths the
plan did not know, and pushes HEAD with `--follow-tags` when the repo opts in. Before it
commits anything, `--apply` also refuses: while another process's ceremony holds the tree
(`ceremony`, the lock above); a plan made on another branch than the tree is on now
(`plan-invalid`: the ceremony moved the tree; the plan records `branch`); and, when it will push,
a push that would strand the commits off `main` (`src/features/commit/push-guard.ts`): `main` in
GitHub mode (`on-main`), a branch whose upstream is gone from origin (`git ls-remote`), or in
GitHub mode a branch whose PR is merged (`branch-gone`). Each leaves the changes uncommitted. The
repo opts in to the push with `vibes.json`
`publish.push: true` or GitHub mode (`publish.prs: true`), unless `publish.remote: "none"` or
`publish.push: false`; no `vibes.json`, no push. `--push` pushes anyway, `--no-push` skips; the last line says which decided (`pushed HEAD with tags (vibes.json publish.prs (GitHub mode))`, `not pushed (no vibes.json)`, `--push`, `--no-push`); no `origin` is an error after
the commits. A case-only rename on a case-insensitive checkout commits plainly when nothing
outside the group is staged.

**A scoped commit** (`commit --plan --paths <path> ...` or `--paths-from <file>`;
`src/features/commit/scope.ts`) plans only the changed paths the scope names, so any agent
committing in a busy tree leaves every other dirty file alone: a relay committing the paths its
worker changed, or a session whose neighbours hold work uncommitted on purpose. An entry is a
repo-relative path or a folder (everything under it; `./`, a trailing `/` and an absolute path
under the root are normalized; another repo's path is dropped); a rename is in scope when either
side is. `--paths-from` reads a worker's `result-<n>.json` (`rig_core.worker`: this repo's entry
of `changed_by_repo`, matched by real path; none means nothing here), a JSON list, or one path per
line (`#` lines skipped); `--paths` and `--paths-from` add up and go with `--plan` only. The plan
records `scope`; with nothing in scope it has no groups and stderr says `scoped: nothing to
commit`. It formats only its own paths, with the pre-commit hook's formatters (git-hooks
`loadConfig`, by file pattern), never `yarn fmt` over other sessions' files. Check and test still
run on the whole tree (as the hooks will); a failing one carries the files its output names,
split into `inside` and `outside` the scope (`src/features/commit/blame.ts`: repo files named in
the output), and stderr says `red only outside the scope (...)`: another session's, not this
pass's. Everything else is the same as a whole-tree plan: the ceremony lock, `--wait`, the
branch check and the push backstop on `--apply`, which reports as left over only changed paths
inside the scope.

**A declared package** (`vibes-flow working <package> --for 2h "<ticket>: <why>"`): a
whole-tree plan leaves out every group a live declaration names, its lockfile included (the
lockfile rides with the workspace whose manifest changed), records them as `working`, and stderr
says so; `--apply` does not report them as left over. A scoped plan ignores declarations: its
paths say what it commits, so the declaring session commits its own package with `--paths`. The
unit is the commit group because it already is the unit of the plan, the scopes and the
ownership map (owner, 2026-12-04: "It might be enough to declare what package you're actively
working on"); path-level holds were not built. An open ticket naming a path is a claim, not a
declaration: tickets name packages all the time, and a whole-tree pass must keep committing them.

## Streams, `--json`, exit codes

- **stdout:** the result. **stderr:** `vibes-flow: <why>`.
- **`--json`:** the same result as one JSON document on stdout, nothing else printed. For
  `status` that is the report (`branch`, `upstream`, `dirty`, `unpushed`, `openBranches`,
  `openCeremonies`, `holds`, `working`, `pr`, `reusedBranch`, `links`, `ceremony`, `lock`, `landing`, `github`,
  `blockers`, `next`).
- **Exit codes:** 0 ok; 1 a refusal (it names its rule and fix) or a failure (not in a git
  repository); 2 usage: no command, an unknown command or flag, an extra argument.

## State: the log lines

State lives in today's `.devnotes/log/<YYYY-MM-DD>.md`, the one record agents already read. In a
repo that logs per person (the folder holds `<date>-<login>.md` files), lines go to the operator's
file (login from `VIBES_LOG_LOGIN`, else `gh api user`; neither: `<date>.md`) and the parser reads
every person's. The parser (`src/features/ceremony/log.ts`) looks back over the newest seven days,
because a branch can stay open for days. Lines are bullets that start with the marker:

| Line                                                                         | Opens or closes                          |
| ---------------------------------------------------------------------------- | ---------------------------------------- |
| `- BRANCH OPEN: <branch>, <what>, HH:MM; agents commit here, ...`             | opens the branch                         |
| `- RELEASE CEREMONY: <branch>, HH:MM, about N min.`                           | opens a ceremony                         |
| `- RELEASE CEREMONY done: <branch> -> main (...)` or `done, HH:MM: <branch>`  | closes the ceremony and the branch's BRANCH OPEN |
| `- HOLD: <snag>, HH:MM`                                                       | opens a hold                             |
| `- HOLD cleared: <snag>`                                                      | closes the hold with the same snag text (case-insensitive) |
| `- WORKING: <package> until [YYYY-MM-DD ]HH:MM: <who: why>`                   | declares work in the package until then (the date only when not the line's day); a newer one for the package replaces it |
| `- WORKING done: <package>`                                                   | ends the declaration                     |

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

## The lookup cache

One command is one **run**, and a run asks git a fixed fact once. `withGitMemo` (`src/git.ts`)
opens the run: the CLI's `run` and each command's function (`status`, `openBranch`, `ceremony`,
`landPr`, `finish`, `makePlan`, `applyPlan`) wrap their body in it, and a nested call (the
ceremony's landing) shares the outer run's memo. Outside a run nothing is cached. Nothing is kept
across processes or on disk.

- **Cached for the whole run** (`isFixedFact`): `rev-parse --show-toplevel`, `--git-dir`,
  `--git-common-dir`, `--git-path <name>`, `remote get-url <name>` and `config --get core.*`.
  No step of flow or publish changes them (neither adds a remote, moves a work tree or sets
  `core.*`), so there is no invalidation: they end with the run.
- **Never cached:** whatever a commit, merge, switch, fetch, push or branch delete moves (the
  branch, `HEAD`, any ref, `branch.*` config set by `push -u`, the tree's status). A step that
  needs one reads it, and a caller that already read it passes it on (the ceremony and `land`
  read the branch once before the lock and hand it in; `land` reads it again after each CI wait,
  since the tree may be moved meanwhile; `status` reads the carried done line once). Correctness
  over speed: a stale branch or sha after a merge would be a real bug, so a moving fact is passed
  as a value whose lifetime the reader can see, never memoized.
- **One fetch per run:** the finish fetches the remote once (`--prune`), then fast-forwards `main`
  locally; the branch delete's push drops its tracking ref, so there is no closing prune.

`tests/spawns.ts` counts the git processes a call starts (a logging `git` first on PATH); the
landing and the GitHub-mode ceremony tests assert no fixed fact is asked twice, one fetch, and a
ceiling on the count (git processes, before → after the cache: `land` 51 → 40, the GitHub-mode
ceremony 107 → 90, the ceremony outside GitHub mode 80 → 56, `status` 12 → 10, `branch` 17 → 16).

## Layout and tests

`src/cli.ts` is the stable entry (routes only); `src/commands/` are thin; the sub-domains are
features: `ceremony` (log lines, holds, what is open), `finish` (PR state, refusals, next step).
`branch` (the name validator and open or join) is its own feature; `commit` gets its folder in the pass that builds it.

`branch`: on a feature branch it prints `joined <branch>` and changes nothing (exit 0), even for another name. On `main` it fetches, cuts from `origin/main`, commits BRANCH OPEN alone and pushes `-u`; modified tracked files carry over and are reported, untracked files are left alone. Names are `<type>/<slug>` with a conventional type; a bad name or missing text is a usage error (2).

`stale`: an open BRANCH OPEN line whose branch has no `origin/<branch>` tracking ref and has a merged PR (`gh pr list --head <b> --state merged`). It reads local tracking refs, so run `git fetch --prune` first for a fresh answer. The current branch is never stale.

Tests drive the code against temp repos with a bare remote and a stub `gh` first on `PATH`
(`tests/fixtures.ts`), no network. Design goals, one per file:

- `tests/features/ceremony/log.test.ts`: the parser reads the line shapes the repos really write
  and skips prose about them; a line written is a line read; the file helpers create today's log
  and keep lines apart; per-person day files are written for the given login and all read, the
  seven-day window counting days, not files.
- `tests/features/board/board.test.ts`: the board takes front matter and the last `Owner to
  decide:` line, orders tracks as the README links them, shows the tracks' Now with links from its
  folder, and leaves closed tickets out.
- `tests/features/finish/pr.test.ts`: the state machine maps gh's JSON to six states; every
  refusal applies for its condition; the next step follows urgency; gh failures never throw.
- `tests/features/branch/open.test.ts`: names are validated; open cuts from `origin/main`, commits its BRANCH OPEN line alone with the trailer and pushes; with other sessions' lines uncommitted in the day file (tracked or new) only flow's line is committed and theirs stay in the working tree; join never switches; carried files are counted.
- `tests/features/finish/finish.test.ts`: finish merges with `--merge` only and deletes the branch locally and on origin; the done line lands in `main`'s committed log and `main` is clean; a failed merge reverts the done commit (pushed) and a rerun lands one done line; each gate rule refuses with nothing merged; hold, unhold and log close write their lines.
- `tests/features/land/steps.test.ts`: the runs on a commit read red, pending, green or none; the landing's and the GitHub-mode ceremony's check
  boxes, with the command beside the first open step.
- `tests/features/land/land.test.ts`: through the stub `gh` and a bare remote, `land` merges with
  `--merge` only (never `--admin` or `--auto`), finishes on an
  up-to-date, clean `main` with the branch gone everywhere and the done line in its committed log;
  red CI and an open hold refuse with nothing merged; red CI (or a timeout) keeps the done commit,
  a fix committed on top is pushed once at the resume and merges under the one done commit with
  no revert, a resume with nothing new pushes nothing and waits on the head's runs (a re-run),
  and a fix pushed from elsewhere is fast-forwarded to; a failed workflow hands back and a rerun from `main` resumes without merging again; a PR that
  versioned nothing watches no release run; from `main` with no landing it does nothing; the
  GitHub-mode ceremony versions on the branch, commits the done line before its one push, and
  lands in the same run.
- `tests/features/finish/done-commit.test.ts`: through `land` and the GitHub-mode ceremony, a
  failed merge reverts the done commit (pushed) and a rerun lands one done line; a merge from
  `main` is refused before anything is written; per-person day logs get the announce and the done
  line, committed, with `main` left clean; the done and revert commits carry their trailers; the
  done commit is found by its trailer whatever the subject, and by the older subjects without one.
- `tests/features/ceremony/ceremony.test.ts`: every step runs against temp repos with a bare remote and a stub `gh`; a failing step stops with the record and a rerun resumes at it; red CI names the failing URL; outside GitHub mode red CI at the wait keeps the done line, the checkpoint resume pushes the fix once and `--merge` writes no second line; the merge leaves a clean `main` holding the done line; the next branch starts with its BRANCH OPEN.
- `tests/features/ceremony/local.test.ts`: local-only, in a temp repo with no remote at all and `publish.remote: "none"`: `branch` cuts from local `main`; `ceremony --through --next` gates, versions and tags, merges `--no-ff` with the done line, deletes the branch and cuts the next one, calling no `gh`; the default goes through, `--checkpoint` (or `publish.checkpoint`) stops at the checkpoint and `--merge` goes on; a declared package's uncommitted files ride through, and one whose manifest the version step would write refuses first; a version step that fails half way puts back only what it wrote (others' staged, modified and untracked files stay); `finish` is refused under another process's lock and otherwise merges locally.
- `tests/features/ceremony/pin.test.ts`: the same-tag rule picks the depending package's tag; one batch and one install for Python links; a refused pin (no remote, no tag) leaves the tree as it was; standing links are hot only with `prs`; an upstream with unreleased code refuses early, its own pin and relink edits do not. `tests/features/finish/pr.test.ts` also covers the stale head.
- `tests/features/ceremony/lock.test.ts`: a commit pass, `branch` and a second ceremony are
  refused while another live process holds the lock, the changes left uncommitted; `--wait` plans
  after the release on the branch the tree moved to; the ceremony's own commits and branch are
  not refused; the ceremony holds the lock while it runs and releases it on a refusal; the lock
  blocks its own worktree only; a stale lock is reported by `status` and cleared; the push
  backstop refuses a merged PR's branch, a deleted remote branch and `main` in GitHub mode before
  committing.
- `tests/features/commit/moves.test.ts`: a move across packages and a whole-package move are one group with both sides; ignore rules: the plan lists what git would commit and warns of a hidden folder.
- `tests/features/commit/commit.test.ts`: groups and scopes; apply commits only a group's paths; the old tools' git edge cases (renames, case-only renames, delete and re-add, symlinks, mode changes, mid-merge).
- `tests/features/working/working.test.ts`: a declaration writes its line and `status` shows it
  beside the package's files, not counted as dirty; a whole-tree plan leaves the package and its
  lockfile out and `--apply` does not call them left over; a scoped plan naming it commits it; it
  ends with `--done`, lapses at its time (across midnight too) and renews; only a workspace folder
  or a skill can be declared. A scoped plan formats only its paths with the hook's formatters and
  splits a red gate's files inside and outside its scope.
- `tests/features/finish/carry.test.ts`: `land` and `finish` merge with declared and undeclared
  dirty files present and carry them to `main`, tracked, untracked and branch-changed alike; a
  dirty file `main` also changed is `carry-conflict` after the merge, with the file intact and a
  rerun resuming at finish; a GitHub-mode ceremony start refuses undeclared dirty files only.
- `tests/status.test.ts`: the report is right against a real git history and a bare remote, and
  only reads.
- `tests/cli.test.ts`: help, version, exit codes 0, 1 and 2, `--json` is one document.
