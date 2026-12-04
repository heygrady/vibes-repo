# Relays on Codex and agy drivers

Written by: mid-low agent (sonnet, low), 2026-12-03. No probe model calls were run; only reads and
`--help`/`features list`. Marks: used (repos run it), local (read in code or CLI output here),
docs (adapters.md's recorded docs reading, not tried), probe (none).

## Bottom line

The launcher already does the hard part and is driver-neutral: any shell can run
`uv run python -m rig_core.worker <name> --brief .. --out .. --detach [--thread id]` (local,
worker.py, worker_control.py). So a Codex or agy driver needs a rig-native relay definition plus
sandbox/network settings (skill-only) for terra/sol/hydrogen. A Claude worker needs a small code
change (a `claude` entry in `TURNS`). Details below.

## 1. Can each driver define a relay agent?

- Codex: `.codex/agents/<name>.toml` with name, description, developer_instructions, model,
  model_reasoning_effort, sandbox_mode (docs). Low tier: a luna-class model, effort low.
  `codex features list` shows `multi_agent_v2` stable but off, `multi_agent` deprecated but on
  (local); which one serves custom definitions is unverified (docs row only, "not tried").
- agy: `.agents/agents/<name>.md` with frontmatter name, description, model, tools (docs). Low
  tier is the model slug: `gemini-4-hydrogen-low` (local: reviewers.py; `agy models`). Workspace
  agents may be hidden by folder trust (docs, a reported bug).

Draft, Codex (`.codex/agents/hydrogen.toml`; same body for terra/sol with the worker name changed):

```toml
name = "hydrogen"
description = "A Gemini 4 Hydrogen (low) worker through agy. Brief it in full; it follows AGENTS.md."
model = "<luna slug>"            # lowest Codex tier (see rig_core.reviewers)
model_reasoning_effort = "low"
sandbox_mode = "workspace-write" # network: see section 2
developer_instructions = """
You are a relay to the hydrogen worker. You do none of the task yourself.
Per message: (1) write the standing policy block + the message word for word to
<tmp>/brief-<n>.md; (2) from the repo root run
`uv run python -m rig_core.worker hydrogen --brief <tmp>/brief-<n>.md --out <tmp>/result-<n>.json
--minutes 480 --detach [--thread <id>]`; (3) loop `uv run python -m rig_core.worker wait --out ..
--seconds 150` until `done` (exit 3 = still running; call again); (4) reply with the `response`
field verbatim plus a last line `worker: hydrogen, thread <id>, <s>s, <n> tool steps`;
(5) commit with the commit-everything skill. On error reply with the error text and stop.
"""
```

agy: the same body (copied from templates/relay-agent.claude.md steps 1-5) under frontmatter
`name: hydrogen`/`terra`, `description`, `model: gemini-4-hydrogen-low`, `tools` limited to
shell/read/write. The relay body text is vendor-neutral already except the frontmatter and the
"harness moves a shell command to the background after 3 minutes" note (local: launcher.md).

## 2. Can the subagent run the launcher? Sandbox

- Codex driver: workspace-write has no network by default (adapters/brief; the repo's own
  codex-worker.config.toml sets `network_access = false` for workers). The launcher must reach
  agy/Codex vendor APIs, and it spawns `codex exec` or `agy` as child processes. Two obstacles:
  (a) network: relay definition needs `sandbox_mode = "workspace-write"` with
  `[sandbox_workspace_write] network_access = true`, or approval for the command prefix
  `uv run python -m rig_core.worker`; (b) the relay needs write access to `~/.cache/rig-core/turns/`
  (local: launcher.md registry) and, for agy, `~/.gemini/antigravity-cli/` (state, docs). Add them
  to `writable_roots`. Nested sandboxes: a Codex child started by a sandboxed Codex relay applies
  its own seatbelt on macOS, which commonly cannot nest; unverified (probe needed).
  The relay is a trusted, thin process, so a dedicated relay profile with network on and
  `.git` still closed is the narrowest honest setting. Widening is the owner's decision
  (sandbox.md "Widening").
- agy driver: `enableTerminalSandbox` hides everything unmounted. The relay needs mounts for
  `~/.local/bin`, uv's Python and cache, `~/.cache/rig-core`, the Codex binary and `~/.codex`
  (the codex worker reads its sessions there), plus the vendor network. agy-worker.settings.json
  is the template; the relay needs the same toolchain mounts plus the other vendor's state
  folders. Whether agy's sandbox allows outbound network from a subagent: not found (docs gap).
- Same-vendor worker: no relay (SKILL.md: a worker of the driver's own vendor is its own subagent).

## 3. Continuation by thread id

Yes. The launcher keeps the conversation by id, not by relay (local): agy `--conversation <id>`,
Codex `codex exec resume <id>`; each result file and the relay's last reply line carry the id; a
message that names `thread <id>` on its first line continues it "even on your first turn"
(templates/relay-agent.claude.md step 2). So a fresh relay call with the id works, and neither
Codex nor agy needs to resume a finished subagent (both: not found in docs). Cost: the
driver must carry the id from the reply's last line; a state it can hold in its own context. The
thread must stay on disk (`~/.codex/sessions/`, `~/.gemini/antigravity-cli/`, SKILL.md).

## 4. Long turns (up to 8 h)

Nothing in the launcher needs the driver's background notification: `--detach` starts a
supervisor in its own session (`start_new_session=True`, worker_turns.py), and `wait --seconds 150`
returns exit 3 while running (local). The relay loop of repeated 150 s waits works in any harness
whose shell tool allows a 3-minute foreground command; the Claude-only parts are the
"harness backgrounds after 3 minutes" caveat and the background-notification of the parent. For a
Codex or agy relay the equivalent is: the relay subagent loops (about 24 rounds per hour; 192
for 8 h); whether the driver's subagent call has its own timeout is not documented (probe). If it
does, fallback: the driver (not the subagent) starts with `--detach` and polls `wait` between its
own steps, or ends its turn and returns later; the registry (`status`) survives (local). The 2 h
"abandoned" rule (nobody called `wait`) kills a turn whose relay stopped waiting (local:
launcher.md), so the loop must keep calling.

## 5. Claude as a worker

Not today (local): `TURNS = {"agy": agy_turn, "codex": codex_turn}` in worker.py; `preflight`
raises `NotImplementedError("no worker for claude")`. `reviewers.py` has haiku/sonnet/opus
(provider `claude`), and providers/claude.py is the labeller fence: the Agent SDK, `tools=[]`, no
settings or MCP, no CLAUDE.md, a fresh folder. That is the opposite of a worker (needs tools,
repo, AGENTS.md).

What it would take (small code change, one new function in worker.py or a new `worker_claude.py`):
`claude_turn(reviewer, effort, brief, thread, minutes)` running
`claude -p --output-format stream-json --model <m> --effort <e> [--resume <session_id>]
--settings <repo claude-worker settings>` from the repo root, with API keys blanked
(`CLAUDE_KEYS` in providers/claude.py), the Claude sandbox/permissions from a declared file
(`.claude/claude-worker.settings.json`, same pattern as the agy/Codex files) with `.git` denied,
no `--dangerously-skip-permissions`; parse `session_id` as the thread and the final result as
`response`; register it in `TURNS`; add a `quota` check (quota.check already knows providers:
unverified for claude). Those flags are my reading of Claude Code's CLI, not probed here. The relay
for a Codex or agy driver is then the same definition with worker `sonnet` or `haiku`. A Claude
worker of a Claude driver stays its own subagent (no relay).

## 6. Verdict (adapter explicit per rig)

| Driver | Verdict |
| --- | --- |
| Codex, calling terra-free vendors (hydrogen, claude later) | Skill-only for hydrogen: add `.codex/agents/hydrogen.toml` (template `relay-agent.codex.toml`) plus a relay sandbox profile (network on, `~/.cache/rig-core` and agy state writable). Open: nested-sandbox probe, and which multi_agent flag serves definitions. |
| agy, calling terra/sol | Skill-only: `.agents/agents/terra.md` (template `relay-agent.agy.md`) plus mounts for Codex's state and network. Open: whether a subagent can reach the network, folder-trust bug. |
| Either, calling a Claude worker | Small code change: `claude_turn` in rig_core worker.py, `TURNS["claude"]`, a declared claude worker settings file; relay text unchanged. |

Not feasible without more evidence: nothing is blocked outright. The one risk worth one probe is
the sandbox (nested seatbelt on Codex; network from an agy subagent). Suggested probe: a
one-line relay that runs `uv run python -m rig_core.worker status` then a read-only
`hydrogen-low` turn, from each driver.

Skill edits needed: agent-workers SKILL.md "Under Codex or agy" paragraph (replace "none built
yet" with the per-rig templates), onboarding.md step 3 (per-rig relay files), sandbox.md (a relay
profile row), and two templates beside relay-agent.claude.md; adapters.md rows gain "relay" notes.

## Probe results (2026-12-03, by the lead session, opus low)

Both workers started directly with `uv run --project ~/projects/vibes-model python -m rig_core.worker`
from vibes-repo (vibes-repo has no rig-core dependency, so its own relays' `uv run python -m
rig_core.worker` cannot work there today: a separate gap).

- **Claude relays misroute a brief about subagents.** Sent through `.claude/agents/terra.md` and
  `hydrogen.md`, a brief saying "use your subagent X" was answered by the haiku relay itself, which
  listed its own tools. Started directly, the workers got it.
- **terra (Codex) -> hydrogen relay: Codex side works.** Codex found `.codex/agents/hydrogen.toml`
  and started it (used). The relay ran the launcher; the agy worker failed:
  `worker failed: JSONDecodeError`. Cause, reproduced with `codex sandbox ... -- agy models`:
  agy needs `~/.gemini/antigravity-cli` writable (log and crash files: "operation not permitted")
  and network (`listen tcp 127.0.0.1:0: bind: operation not permitted`). With both,
  `agy models` works in the sandbox (local). The repo's `.agents/codex-worker.config.toml` has
  `network_access = false` and no agy state root: the owner decides.
- **hydrogen (agy) -> terra relay: agy side does not load custom agents in a worker.** With the
  definition in `.agents/agents/terra.md` or in `~/.gemini/config/agents/terra.md`, the worker's
  `invoke_subagent` sees only `self`, `research`, `image-generator`: `subagent "terra" not found or
  not allowed to be invoked`. `agy agents` lists nothing either (local). Open: whether headless
  `-p` mode or the worker's `--settings` hide custom agents, or the frontmatter needs more fields.
- **Direct hydrogen worker** from vibes-repo: `pong from hydrogen` in 4.6 s (used).
- **Claude worker sandbox** (vibes-model `feat/claude-worker`): `.git` shell write, `.git` Write
  tool and a write outside the repo all denied; nothing created (used).
- **agy calls them swarm agents** (owner: the older "sub-agents" feature is deprecated and confuses
  it). Asked for a swarm agent, the hydrogen worker used the `swarm` tool (`action: "add"`, a name
  and a brief), continued it with `post_message` and `swarm_wait`/`read_board` (used). `swarm add`
  takes no agent definition: a named swarm worker is plain Hydrogen low and does not read
  `.agents/agents/<name>.md`.
- **hydrogen -> terra works with the relay in the swarm brief** (used): the brief was the body of
  `.agents/agents/terra.md` plus the message. The swarm worker ran the launcher, reached the Codex
  terra worker: "pong from terra", `thread 01a23fe6-...`, 5.1 s; the second turn continued the same
  thread, 3.9 s. The agy worker's sandbox allowed the network and Codex's state.
- So the agy adapter of a relay is a brief template for `swarm add`, not an agent definition; the
  Codex adapter is an agent definition (`.codex/agents/<name>.toml`), blocked today only by the
  Codex worker sandbox (network, agy state folder).

## Phase 5 finish (2026-12-03)

- Codex worker network opened by default (owner: "normal" for a subagent); terra ran
  `curl -sI https://example.com` -> `HTTP/2 200` (used). agy's state folder for Codex driving agy
  workers is a documented opt-in only (agent-workers `references/sandbox.md`).
- Claude worker landed in vibes-model (PR #72, rig-core 0.18.0).
- Adapters: `templates/relay-agent.codex.toml`, the agy swarm-brief procedure and the Claude worker
  settings template, in agent-workers `references/other-drivers.md`. `.agents/agents/terra.md`
  removed: agy's `swarm add` never loads it.
- **Open: vibes-repo cannot run its own relays.** Adding rig-core to vibes-repo's dev group fails
  to lock: rig-core depends on vibes-config from vibes-repo by git tag, which conflicts with
  vibes-repo's own editable workspace copy (`Requirements contain conflicting URLs for package
  vibes-config`). A `uvx --from 'rig-core @ git+...@rig-core@0.18.0'` launcher also failed to
  resolve. Workers run from repos that carry rig-core (vibes-model, data-labelling-skill);
  vibes-repo's relays stay as examples until the cycle is broken (a uv override, or a packaged
  launcher: vibes-model 261113-rig-core-agent-worker).
