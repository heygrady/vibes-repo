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
background and you are notified, as with any agent. One turn has 8 minutes (the relay's limit);
a turn cut off there fails with its thread id when one was started, and "carry on" continues it. It it holds the one background stream while it
runs, though the work is on the vendor's quota, not Claude's.

| Worker     | Model, effort                 | Reach for it when                                                                        |
| ---------- | ----------------------------- | ---------------------------------------------------------------------------------------- |
| `hydrogen` | Gemini 4 Hydrogen, low (agy)  | Rewriting or condensing documents, consistency passes, an audit of one text against another |
| `terra`    | GPT terra, low (Codex)        | Well-specified work: checks against the code, mechanical edits, a second read            |
| `sol`      | GPT sol, medium (Codex)       | Harder judgment; it spends the Codex quota fast, so never bulk                           |

Names and models come from one table (`rig_core.reviewers`); a model moves there only.

## Briefing

A worker starts with no context from your session. Brief it as you would a Sonnet agent:

- say it is one of several agents on a shared branch, then the task, the files, what done looks
  like, and what to report;
- "do not stage or commit": the sandbox refuses writes to `.git` anyway, and the commit pass
  commits;
- name a skill by path (`.agents/skills/<name>/SKILL.md`) when it should follow one: Codex lists
  linked skills, agy does not load a skill that is a link out of the repo;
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
  linked repos and the archive. Codex can read everywhere and needs only the caches writable.
- Closed under the files as shipped: writes to `.git` (no staging, no commits) and the network.
  That is the declared files' doing, not the launcher's: a repo that opens either writes the
  reason beside it.
- Enforced by the launcher, whatever the file says: API keys stripped, agy's paid credits off,
  Codex approvals never asked, and no start under the quota floor (`rig_core.quota`).

**A tooling snag is a missing declaration.** `operation not permitted`, a tool "not found" that
is on the PATH, or a config file that "fails to parse" usually means the sandbox cannot see a
path. Check the failing path first (a real syntax error, or a write the files close on purpose,
looks the same); when it is a missing mount, add it to the repo's file and say so in the report.
Do not work around it in the brief.

## The launcher

`rig_core.worker` (vibes-model, `packages/rig-core`): one turn per call, from the repo root.

```sh
uv run python -m rig_core.worker hydrogen --brief brief.md --out result.json
uv run python -m rig_core.worker hydrogen --brief next.md --out result.json --thread <id>
```

The result file has `response`, `thread`, `tools` (each tool step), `notices` (soft denials and
failed commands), `usage` and `seconds`. A failed turn exits 1 with the error on stderr, naming the thread when one was started; `--minutes` is the turn's limit (default 30). The
relays call exactly this; call it yourself only to debug one.

## Setting a repo up

1. The repo's Python environment has `rig-core` (a dependency, or linked: `cross-repo` skill);
   `agy` is on the PATH and signed in, Codex is signed in to the ChatGPT plan (its binary comes
   with rig-core), and `rig-core quota` reads both accounts.
2. Copy `templates/agy-worker.settings.json` and `templates/codex-worker.config.toml` to
   `.agents/`, and change the paths to this repo's toolchain, linked repos and archive.
3. Copy `templates/relay-agent.md` to `.claude/agents/<worker>.md` once per worker, changing
   every `hydrogen` to the worker's name (frontmatter, the launcher command, the status line), the
   description and the settings file it mentions. New agent types appear in a session
   started after the file exists.
4. Probe each vendor once: a brief that runs `yarn fmt:check`, `yarn check`, one test in each
   language and a read of any archive link, reporting exit codes. Add a mount for each
   `operation not permitted`, and run it again until the only reds are real ones.
5. Add a line to the repo's AGENTS.md naming the workers and this skill.

## State and quota

- Each agy turn is saved under `~/.gemini/antigravity-cli/` and each Codex thread under
  `~/.codex/sessions/`; a worker's thread must stay on disk to be continued. agy keeps a rolling
  500 conversations (`agy-jobs`, `references/state.md`).
- Quota is the plan's, never keys or credits; the floor is read before each turn. Hydrogen low
  and terra low are cheap; sol and argon are not.
