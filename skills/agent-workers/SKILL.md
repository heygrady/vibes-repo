---
name: agent-workers
description: Delegating a task to another vendor's coding agent as if it were one of your own subagents - a hydrogen (Gemini, through agy), terra or sol (GPT, through Codex) worker that runs headless in the repo, follows AGENTS.md, keeps its conversation across turns and answers through a thin Haiku relay agent; which worker suits which task, how to brief and continue one, what its sandbox allows (the repo's declared settings), what to expect back, and how to set a repo up for workers. Use when asked to "use a hydrogen agent to", "have terra do", "give this to sol", when a task suits a cheap capable second agent or a read from another model, when a worker hits a tooling snag, or when adding workers to a repo. A labeller or reviewer call (a model that only reads a packet and answers) is the agy-jobs skill instead.
---

# Agent workers

A worker is another vendor's coding agent doing a normal agent job in the repo: it reads
AGENTS.md, uses its tools, edits files and reports. Owner, 2026-11-13: "Treat it like sonnet, is
the ideal", "We'd want to trust it more than babysit it." It is not a labeller call: those are
fenced in to read one packet and answer (`agy-jobs`).

## Using one

Spawn it like any subagent and continue it the same way:

```text
Agent(subagent_type: "hydrogen", prompt: <the brief>)
SendMessage(to: <that agent>, message: <the next turn>)
```

The agent you spawn is a Haiku relay (`.claude/agents/<worker>.md`): it hands the brief to the
launcher, waits, and returns the worker's reply word for word with one status line. A follow-up
continues the same conversation, so the worker remembers the first turn. It runs in the
background and you are notified, as with any agent. A turn is not a race against a clock: the
relay starts the worker detached and waits for it, so one turn may run up to 8 hours,
the ceiling, which is also the default. Never set a short `--minutes` and never tell a worker to stop by a
minute mark (owner, 2026-11-18: a 60-minute limit killed sol mid-job, "an unforced error"). A turn that does reach its limit fails with its thread id, and
"carry on" continues it; for work that long, ask the worker to keep a state file as it goes.
A message to a relay that has already finished resumes it and continues the same worker
conversation; a manager that is itself a subagent spawns and continues relays the same way. It holds the one background stream while it
runs, though the work is on the vendor's quota, not Claude's.

| Worker     | Model, effort                 | Reach for it when                                                                        |
| ---------- | ----------------------------- | ---------------------------------------------------------------------------------------- |
| `hydrogen` | Gemini 4 Hydrogen, low (agy)  | Rewriting or condensing documents, consistency passes, an audit of one text against another |
| `terra`    | GPT terra, low (Codex)        | Well-specified work: checks against the code, mechanical edits, a second read            |
| `sol`      | GPT sol, low (Codex)          | Detailed work with many decisions; `effort: medium` as a brief's first line is the rare exception (it spends the quota fast); never bulk |

Names and models come from one table (`rig_core.reviewers`); a model moves there only.

## Briefing

The brief, the report and what to read of it are the [delegate](../delegate/SKILL.md) skill; the
notes here are what differs for another vendor's agent.

A worker starts with no context from your session. Brief it as you would a Sonnet agent:

- say it is one of several agents on a shared branch, then the task, the files, what done looks
  like, and what to report;
- "do not stage or commit": the sandbox refuses writes to `.git` anyway, and the commit pass
  commits;
- name a skill as you would to any agent ("use the test-doctor skill"). agy lists a skill only
  when its real path is inside the repo (a relative link into the installed skills package);
  for one that is still an absolute link, give the path (`.agents/skills/<name>/SKILL.md`);
- ask for the report you want (a table, counts, what it was unsure of): the relay passes it on
  unedited.

Workers make mistakes and correct them, like any agent. The first hydrogen rewrite cut live facts
from a document; asked to audit against the old text it found them, and terra then caught two of
its restored statements disagreeing with the code. Read the report, spot check what looks off,
and use a second worker as the second read when the result matters.

## What a worker may do

The repo declares it, in each vendor's own settings format, and the launcher passes the file on
every call. A repo without the file has no workers of that vendor. The vendor's sandbox stays on;
`--dangerously-skip-permissions` and its Codex twin are never used.

| File                                 | Vendor | What it holds                                                                                          |
| ------------------------------------ | ------ | ------------------------------------------------------------------------------------------------------ |
| `.agents/agy-worker.settings.json`   | agy    | Sandbox on, `proceed-in-sandbox`, and the mounts: `read_file(path)` read-only, `write_file(path)` read-write |
| `.agents/codex-worker.config.toml`   | Codex  | `sandbox_mode = "workspace-write"`, the writable folders outside the workspace, network                |

- `~/` in either file is the home folder (the launcher expands it), so the files are portable.
- agy's sandbox hides everything not mounted, so its file lists the toolchain (the Vite+ install,
  `~/.local/bin`, uv's Pythons and cache, yarn's folder and `~/.yarnrc.yml`, git config), the
  linked repos, the repos this one bridges to (their worktrees too: a worktree is its own path)
  and the archive. Codex can read everywhere and needs only the caches writable.
- Closed under the files as shipped: writes to `.git` (no staging, no commits) and the network.
  That is the declared files' doing, not the launcher's: a repo that opens either writes the
  reason beside it.
- Enforced by the launcher, whatever the file says: API keys stripped, agy's paid credits off,
  Codex approvals never asked, and no start under the quota floor (`rig_core.quota`).

**A tooling snag is a missing declaration.** `operation not permitted`, a tool "not found" that
is on the PATH, or a config file that "fails to parse" usually means the sandbox cannot see a
path. Check the failing path first (a real syntax error, or a write the files close on purpose,
looks the same); when it is a missing mount, it is fixed in the repo's file, never worked around
in the brief.

**A test that fails only inside the sandbox is a finding about the test, not a snag to get past.**
The sandbox hides what a portable test never needs: the network, other processes, the archive,
sibling repos, real models. A test that binds localhost (`listen EACCES`), lists real processes
(`psutil` or `sysctl`: `operation not permitted`), reads live data or loads a model is very
likely off policy (`test-doctor`: tests mock externals and use tiny fixtures; live data or models
only under a written policy). The worker reports each one with what it touched and moves on; it
does not chase the test green, and nobody widens the sandbox for it. The lead tickets the test for
a `test-doctor` pass. The other reading is equally possible: the sandbox is too tight for honest
work (a test of a real server needs a port). That is decided per kind, once the test's policy is
understood, and the declared files change then; keep the cases in the repo's trust file so the
pattern shows. The commit pass outside the sandbox proves the work, not the test's policy.

### Connected repos

Work here spans repos: a skill fix in vibes-repo found from a customer, a launcher change in
vibes-model, a bridge fix in another repo's worktree. A worker that can only write in the repo it
was started from is blocked on all of it, and the task falls back to a Claude agent. So a repo
declares its **connected repos** in its worker files at setup, as one standing decision by the
owner, not one snag at a time:

| Connection                                             | Read | Write                                           |
| ------------------------------------------------------ | ---- | ----------------------------------------------- |
| The vibes repos (vibes-repo, vibes-model, vibes-package) | yes  | yes: skills, docs and shared packages are fixed where they live |
| A repo this one bridges to (its consumer or its source) | yes  | its bridge worktree only; its main tree stays closed while other sessions work there |
| An unrelated repo                                      | no   | no                                              |

- **`.git` stays closed in every one of them.** A worker edits; the commit pass of the repo that
  was edited commits, from that repo's root, on its hot branch.
- **A worker follows the edited repo's rules**: the brief names that repo's `AGENTS.md`, and the
  report says which repos were touched. Each touched repo gets its own log line and commit pass
  (`cross-repo` skill).
- **The list is written in both files** (`read_file` / `write_file` lines for agy,
  `writable_roots` for Codex), with a comment naming the owner's decision and its date. A repo
  added to the family later is one more line and one probe.
- **A repo that has its own sessions gets its own worker files too** (Setting a repo up), so a
  session there has workers without borrowing another repo's sandbox.

**Widening a worker's sandbox is the owner's decision.** The declared files are permission
settings: an agent that adds a mount on its own is changing what its own delegates may reach, and
the harness refuses it (Claude Code's auto mode denies the edit as self-modification). So:

1. **Check before you brief.** A task about another repo, a worktree or a drive needs that path
   in the worker's file. Codex reads everywhere; agy sees only what is mounted. Read the file
   first; a missing mount found after the worker starts costs a turn.
2. **Ask with the exact line**, once: the path, `read_file` or `write_file`, which worker, and
   what it is for. Reads of the owner's own sibling repos are a small ask; a write outside the
   repo is a real one and says why the work cannot be done from inside.
3. **When the owner says yes, make the edit yourself**: their go is the authorization, and the
   edit then goes through. Run the probe below. Say in the report what was added.
4. **Meanwhile, do not stall**: give the task to a worker that can already read the path (a
   Codex worker, a Claude agent), or have the blocked worker write a script that you run.

**The probe**, after any change to a declared file: one worker turn that lists the new path,
reads one file in it, and tries to create a file there (which must fail for a read mount and
succeed for a write mount), reporting each exit code.

## The launcher

`rig_core.worker` (vibes-model, `packages/rig-core`; its docs have the guarantees), from the repo
root. The relays use the detached form for every turn:

```sh
uv run python -m rig_core.worker hydrogen --brief brief.md --out result.json --detach [--thread <id>]
uv run python -m rig_core.worker wait --out result.json --seconds 150   # exit 0 done, 3 still running: call again
uv run python -m rig_core.worker stop --out result.json                 # end the turn and its processes
uv run python -m rig_core.worker status --dir <folder>                  # turns found by their state files
```

The result file has `response`, `thread`, `tools` (each tool step), `notices` (soft denials and
failed commands), `usage` and `seconds`; a failed turn has `error` and the `thread`. Without
`--detach` the command blocks until the turn ends (default limit 30 minutes), which is what the
labeller code uses. Call it yourself only to debug a relay.

**How long.** A turn's limit is 8 hours, the ceiling, unless `--minutes` says otherwise. The limit
is a guard against a hang, not a budget: a worker that finishes in two minutes costs two minutes.
The relay waits in rounds of 150 seconds for as long as the turn runs (the harness moves a
subagent's shell command to the background after 3 minutes, and the relay then loses the result);
a round that comes back "running" is normal. Leave the default for any real work. Don't put a
clock in the brief either ("stop by minute 50"). Ask for a state file kept as it goes, so a turn
that does end early loses nothing. A stuck turn is stopped with `stop` once its state file shows
it stuck, not pre-empted by a short limit. Owner, 2026-11-18, after a 60-minute default killed a
sol turn mid-job: "Don't set insanely small time limits that kill these other agents... This is
an unforced error."

**Cleaning up is the launcher's job, on a policy** (the numbers live in rig-core's
`worker_policy.py`; owner, 2026-11-13: lean relaxed, "2-8 hours of being a cheap detached process
is probably the right zone for auto cleanup"):

| Case      | When                                                   | What happens                                                                 |
| --------- | ------------------------------------------------------ | ---------------------------------------------------------------------------- |
| Limit     | The turn reaches its limit (8 h, the default and ceiling) | The supervisor ends the vendor's process group and writes a failed result with the thread id |
| Abandoned | Nobody has called `wait` on a running turn for 2 hours | The same, with `abandoned: no wait for 2h`                                   |
| Orphaned  | The supervisor is gone and the vendor's processes live | `reap` ends them and writes `worker process died`; every new turn runs `reap` first |
| Retention | A registry entry is older than 7 days                  | `reap` deletes it                                                            |

Turns are listed in one registry (`~/.cache/rig-core/turns/`), so `python -m rig_core.worker
status` shows every turn on the machine and `python -m rig_core.worker reap` cleans up without
knowing where a turn was started. Nothing needs a cron: the system cleans itself as it is used,
and `reap` is one line in a session's leftovers step (work-loop, Finish). A relay still never ends
its reply while its turn is running. Result and brief files at the caller's own paths are the
caller's; a relay's temp folder goes with the system's temp cleaning.

**Measuring memory inside the sandbox.** `/usr/bin/time -l` is refused there. Use
`uv run rig-core peak -- <command>`: it passes the exit code through and prints the peak resident
memory and wall time, which is what a resource plan needs.

## Setting a repo up

[references/onboarding.md](references/onboarding.md) is the whole procedure: prerequisites, skills
that agy can load, the two declared files, the relays, the probe with its table of what each
failure means, and the AGENTS.md line. In short: install the skills package and relink, copy the
templates from `templates/` and edit the paths, probe each vendor until the only reds are real.

A worker cannot do the two declared files: Codex's sandbox keeps `.agents/` read-only (a worker
does not write its own sandbox), so the lead writes them, on the owner's yes. A worker can do the
rest (relays, the AGENTS.md line, the checks). A repo with other toolchains mounts them too (Deno:
`read_file(~/.deno)` and its cache writable).

## State and quota

- Each agy turn is saved under `~/.gemini/antigravity-cli/` and each Codex thread under
  `~/.codex/sessions/`; a worker's thread must stay on disk to be continued. agy keeps a rolling
  500 conversations (`agy-jobs`, `references/state.md`).
- Quota is the plan's, never keys or credits; the floor is read before each turn. Hydrogen low
  and terra low are cheap; sol and argon are not.
