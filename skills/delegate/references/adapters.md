# Adapters: the same feature on each rig

The skills describe a feature once, in Claude Code's words, and mean the general idea. Claude,
Codex and agy aim for the same features, so each usually has its own version under another name or
in another folder. This page maps them. The rig running a skill decides what it can do and how;
where a rig has no equivalent yet, it says so in its report and does the step another way.
Subagents themselves are a given on all three (owner, 2026-12-03: "codex also can do sub agents.
It's just a natural capability of the rigging. We can presume that capability").

Code is explicit about the adapter it uses: a module, function or config named for its rig
(`claude`, `codex`, `agy`), never a Claude path or flag presented as the only way.

Owner, 2026-12-03: "If relay is just what claude calls it, be clear what you mean by it and the
harness performing the skill can decide for itself what it is capable of or how it does that
thing."

How sure each row is: **used** (the repos run it today), **local** (seen in the installed CLI's own
output), **docs** (read in vendor or third-party docs, not tried here). Checked 2026-12-03 against
codex-cli 0.174.0 and agy 1.5.23.

## Terms

- **Subagent**: an agent the session starts with a brief, which works on its own and reports back.
- **Agent definition**: a file that names a subagent and fixes its instructions, model, effort and
  tools, so it can be started by name.
- **Worker**: another vendor's coding agent, run headless through its own CLI, that works in the
  repo ([agent-workers](../../agent-workers/SKILL.md)).
- **Relay**: a subagent of the driving rig whose only job is to hand a brief to a worker, wait,
  and bring the reply back word for word. It is how a session uses a worker as if it were its own
  subagent. Built as Claude and Codex agent definitions and an agy swarm brief
  ([agent-workers/references/other-drivers.md](../../agent-workers/references/other-drivers.md)).

## The map

| Feature | claude | codex | agy |
| --- | --- | --- | --- |
| Subagent, its name for it | subagent (`Agent` tool) (used) | subagent (used) | swarm agent: the `swarm` tool, `action: "add"`, a name and a brief (used); the older sub-agents tool is deprecated and sees only built-ins (used) |
| Agent definition, in the repo | `.claude/agents/<name>.md` (used) | `.codex/agents/<name>.toml` (used) | `.agents/agents/<name>.md` (docs); `swarm add` does not load it (used): the definition goes in the brief |
| Agent definition, per user | `~/.claude/agents/` (used) | `~/.codex/agents/` (docs) | `~/.gemini/config/agents/` (docs) |
| Definition format | Markdown, frontmatter `name`, `description`, `model`, `effort`, `tools` (used) | TOML: `name`, `description`, `developer_instructions`; optional `model`, `model_reasoning_effort`, `sandbox_mode` (docs) | Markdown, frontmatter `name`, `description` required; `model`, `tools`, `skills`, `subagent`, `mainAgent`, `permissionMode` (docs) |
| Effort for a subagent | `effort` in the definition or the call (used) | `model_reasoning_effort` (docs) | the model slug's suffix (`-low`, `-medium`) (local: `agy models`) |
| Continue a finished subagent | `SendMessage` to it (used) | not found in docs; a relay continues its worker by thread id (used) | `post_message` with `@<name>` (used) |
| Repo definitions need trust | no | project config applies to trusted projects only (docs) | folder trust may hide workspace agents (docs, a reported bug) |
| Headless call (a worker turn) | `claude -p` (used) | `codex exec`, `codex app-server` (used) | `agy -p='<prompt>' --model <slug>` (used; `-p` takes the next word as the prompt) |
| Host marker (set in the session's environment) | `CLAUDECODE=1` (local) | `CODEX_THREAD_ID` (local) | `ANTIGRAVITY_AGENT` (local) |
| List the models | the model list in its docs | `codex debug models` (used) | `agy models` (used) |
| List the agents | `/agents` | `codex agents` opens the session picker (local) | `agy agents`, though workspace agents may be missing; `/agents` in the CLI (docs) |

agy's workspace folder is `.agents/`, the same rig-neutral folder vibes repos already keep
skills and worker settings in.

A worker started from another rig inherits the outer rig's marker too, so more than one marker
can be set; a tool that cannot tell which is innermost asks for an explicit choice.

## When a row changes

A rig ships the missing feature, or a "docs" row is tried: change the row and its sureness here,
in the same change as whatever relied on it. A skill that needs a forked feature links this page
rather than restating a rig's details.
