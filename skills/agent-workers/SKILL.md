---
name: agent-workers
description: Delegating a task to another vendor's coding agent as if it were one of your own subagents - a helium (Gemini, through agy; legacy hydrogen phased out), terra or sol (GPT, through Codex) worker that runs headless in the repo, follows AGENTS.md, keeps its conversation across turns and answers through a relay (a thin low-low subagent of the driving rig); which worker suits which task, how to brief and continue one, what its sandbox allows (the repo's declared settings), what to expect back, and how to set a repo up for workers. Use when asked to "use a helium agent to", "use a hydrogen agent to", "have terra do", "give this to sol", when a task suits a cheap capable second agent or a read from another model, when a worker hits a tooling snag, or when adding workers to a repo. A labeller or reviewer call (a model that only reads a packet and answers) is the agy-jobs skill instead.
---

# Agent workers

This skill owns **delegating repo tasks to another vendor's headless coding agent** (`helium`,
`terra`, or `sol`; `hydrogen` is legacy, phased out in favor of `helium`) through a **relay**: a thin low-low subagent of the rig driving the session,
whose only job is to hand the brief to the worker and bring the reply back. It exists so an agent can hand off repo work to
another vendor's coding agent without babysitting it, and teaches which worker to pick, how to
spawn and brief one, and where sandbox, launcher, and onboarding rules live. A worker reads
`AGENTS.md`, uses its tools, edits files, and reports like a mid-low agent. What each rig calls
subagents and agent definitions: [delegate/references/adapters.md](../delegate/references/adapters.md).

- **Labeller or reviewer calls** (fenced in to read one packet and answer): use the `agy-jobs` skill
  instead.
- **General delegation rules** (briefs, reports, what to read): [delegate](../delegate/SKILL.md).
- **Sandbox, snags, connected repos, and widening mounts:** read
  [references/sandbox.md](references/sandbox.md) when a worker hits a permission error, a test
  fails only in the sandbox, or a task touches another repo.
- **Launcher CLI, cleanup policy, and memory measurement:** read
  [references/launcher.md](references/launcher.md) when debugging a relay, running `reap`, or
  measuring memory inside the sandbox.
- **Setting a repo up:** read [references/onboarding.md](references/onboarding.md) when adding
  workers to a repo.

## Using a worker

Spawn a worker like any subagent and continue it the same way. The relays are built as Claude
Code agent definitions so far; under Claude Code:

```text
Agent(subagent_type: "helium", prompt: <the brief>)
SendMessage(to: <that agent>, message: <the next turn>)
```

The agent you spawn is the relay (Claude: `.claude/agents/<worker>.md`, haiku at low effort): it
hands the brief to the launcher, waits, and returns the worker's reply word for word with a status line and a `changed:` line (the files the turn changed in each repo it may write, from the launcher's `changed_by_repo`). A follow-up
continues the same conversation, so the worker remembers the first turn. It runs in the background
and notifies you when done. A message to a finished relay resumes it and continues the same worker
conversation; a manager that is itself a subagent spawns and continues relays the same way. It
holds one background stream while running, on the worker vendor's quota rather than the driver's.

Under Codex the relay is an agent definition (`.codex/agents/<worker>.toml`); under agy it is a
swarm agent carrying the relay steps in its brief (agy calls subagents swarms). Both, and Claude
workers for those drivers: [references/other-drivers.md](references/other-drivers.md). A worker of
the driver's own vendor is just its own subagent: no relay needed.

One turn may run up to 8 hours (the default and ceiling). Never set a short `--minutes` and never
tell a worker to stop by a minute mark. A turn that reaches its limit fails with its thread id, and
`"carry on"` continues it; for long work, ask the worker to keep a state file as it goes.

| Worker     | Tier, effort                 | Reach for it when                                                                                    |
| ---------- | ---------------------------- | ---------------------------------------------------------------------------------------------------- |
| `helium`   | agy low/mid, low             | Rewriting or condensing documents, consistency passes, an audit of one text against another (replaces legacy `hydrogen`, phased out) |
| `terra`    | Codex mid, low               | Well-specified work: checks against the code, mechanical edits, a second read                        |
| `sol`      | Codex high, low              | Detailed work with many decisions; `effort: medium` as a brief's first line is the rare exception (it spends the quota fast); never bulk |
| `qwen4`    | Qwen4 on our GPU, high       | Well-specified work (mechanical edits, code mods, checks against the code) with no quota; `effort: low` or `effort: xhigh` as a brief's first line; it needs the GPU server, which the operator asks for ([grok-local](references/grok-local.md)) |
| `haiku`, `sonnet`, `opus` | Claude low, mid, high; low | For a Codex or agy driver: Claude as the other vendor ([other-drivers](references/other-drivers.md)) |

Names and models come from one table (`rig_core.reviewers`), always the family's newest release
([rigs](../delegate/references/rigs.md)); a model moves there only.

- **State:** each agy turn is saved under `~/.gemini/antigravity-cli/` and each Codex thread under
  `~/.codex/sessions/`; a worker's thread must stay on disk to be continued. agy keeps a rolling
  500 conversations ([agy-jobs state](../agy-jobs/references/state.md)). A `qwen4` turn is a grok session
  under `~/.grok/sessions/`.
- **Quota:** quota is the plan's, never keys or credits; the floor is read before each turn.
  `helium` low and `terra` low are cheap; `sol` is not. `qwen4` spends no quota but holds the GPU: the
  operator asks for its server (`up`, then `down`); the relay never reserves it.

## Briefing

Follow [delegate](../delegate/SKILL.md) for the brief and report structure. A worker starts with
no context from your session; brief it as you would a mid-low agent:

- Say it is one of several agents on a shared branch ([work-loop/references/hot-branch.md](../work-loop/references/hot-branch.md);
  formatting touched files is always safe), then state the task, the files, what done looks like,
  and what to report.
- The sandbox refuses writes to `.git`, so a worker never commits itself. Each turn the relay
  reports the files it changed in each repo (`changed:`, relay step 4, from the launcher's
  `changed_by_repo`), and you commit them with the rest of your task at your finish. When a
  worker's process needs a commit (the brief asks, or its work loop reaches commit-everything),
  it ends its report with `commit: requested`; the launcher records `commit_requested`, and the
  relay commits only the worker's own paths in each touched repo (commit-everything's scoped
  pass, `vibes-flow commit --plan --paths-from <result>`; relay step 5; owner, 2026-12-04:
  commit on request, never after every turn, never a separate push), so your half-written files
  stay yours. A turn's changes are a snapshot: an edit another agent makes in the same files
  during the turn is counted too. Ask for a commit in the brief only when the work must land
  before your finish. The relay also puts a standing policy block at the top of every brief it sends (no
  `.git`, the shared branch, the report shape: relay step 1; owner, 2026-11-19, after a brief that
  told sol to commit sent it into the closed `.git`), so a brief that forgets it is still safe.
- Name a skill as you would to any agent (`"use the test-doctor skill"`). agy lists a skill only
  when its real path is inside the repo (a relative link into the installed skills package); for
  one that is still an absolute link, give the path (`.agents/skills/<name>/SKILL.md`).
- Ask for the report you want (a table, counts, what it was unsure of): the relay passes it on
  unedited.

Read the report, spot check what looks off, and use a second worker as the second read when the
result matters.

## Sandbox and snags

The repo declares what a worker may do in `.agents/agy-worker.settings.json` (agy),
`.agents/codex-worker.config.toml` (Codex), `.agents/claude-worker.settings.json` (Claude) and
`.agents/grok-worker.sandbox.toml` (qwen4 through grok). The vendor's sandbox stays on;
`--dangerously-skip-permissions` and its Codex twin are never used.

Read [references/sandbox.md](references/sandbox.md) when a worker hits a permission error, a test
fails only inside the sandbox, a task touches another repo, or you need to widen mounts and run
the probe.

## Launcher and cleanup

`rig_core.worker` (`packages/rig-core` in vibes-model) runs every turn.

Read [references/launcher.md](references/launcher.md) when debugging a relay, running `reap` at a
session's leftovers step, or measuring memory inside the sandbox.

## Setting a repo up

Read [references/onboarding.md](references/onboarding.md) for the full procedure: prerequisites,
skills that agy can load, the declared files, the relays, the probe, and the `AGENTS.md` line.

A worker cannot write the declared files (Codex's sandbox keeps `.agents/` read-only), so the
lead writes them on the owner's yes. A worker can do the rest (relays, the `AGENTS.md` line, the
checks). A repo with other toolchains mounts them too (Deno: `read_file(~/.deno)` and its cache
writable).
