# Workers on our own model: qwen4 through Grok Build

A `qwen4` worker is Qwen4-35B-A3B, served by llama-server on the owner's 5090, working as a coding
agent through Grok Build's harness (`grok`). It is a worker like the others (a relay, a brief, a
thread, `changed_by_repo`), with three differences: it spends no quota, it holds the GPU while it
works, and the harness belongs to a vendor whose own models we never use.

**Owner, 2026-12-10:** "For now we NEVER want to log into grok or use a hosted grok model. The
ONLY supported endpoint currently is a llama.cpp agent, with qwen4 as the only tested model for
now." And: "Have qwen handle it implies we need to reserve the job and run it for that session
duration."

## Names and levels

The launcher names are rig-core's local reviewer names, the model card's thinking levels:
`qwen-low`, `qwen-high` (the card's default, the relay's default) and `qwen-xhigh`. Grok sends the
level as `reasoning_effort`, which llama-server hands to the chat template exactly as the
reviewer provider does. `qwen-off` is refused as a worker: grok sets only temperature and top_p
per model, so the card's non-thinking sampling cannot be sent.

## The policy the launcher enforces

`rig_core.worker qwen-<level>` (vibes-model `worker_grok`) refuses to start when:

- grok holds a login (`~/.grok/auth.json`): run `grok logout`;
- the `[model.<key>]` in `~/.grok/config.toml` whose `model` is the reviewer's points at a host
  that is not ours (any `x.ai` or `grok.com` address), or there is no such entry;
- the server does not answer, or serves another model (no silent swap).

xAI keys are stripped from the turn's environment; memory, web search and auto-update are off.

## Install and configure (once per machine)

1. The official installer, read before it runs: `curl -fsSL https://x.ai/cli/install.sh -o
   install.sh`, read it, `bash install.sh`. It installs `~/.grok/bin/grok`, adds `~/.grok/bin` to
   the shell's rc file and links `grok`, `gork` and `agent` into a PATH folder. Never `grok login`.
2. `~/.grok/config.toml` (grok accepts custom models only in the user config):

   ```toml
   [cli]
   auto_update = false

   [models]
   default = "qwen4"
   session_summary = "qwen4"     # every side call on our model, never a hosted default
   web_search = "qwen4"
   prompt_suggestion = "qwen4"
   image_description = "qwen4"
   default_reasoning_effort = "high"

   [model.qwen4]
   model = "qwen4-35b-a3b"       # the id the server's /v1/models lists
   base_url = "http://5090-wsl:8080/v1"
   api_backend = "chat_completions"
   api_key = "local-no-key"      # without a key grok asks for a login, even for a custom model
   context_window = 131072
   temperature = 1.0             # the card's thinking-mode sampling; the rest is the server's
   top_p = 0.95
   reasoning_efforts = [
     { id = "low", value = "low", label = "Low" },
     { id = "high", value = "high", label = "High" },
     { id = "xhigh", value = "xhigh", label = "XHigh" },
   ]

   [features]                    # nothing reaches xAI
   telemetry = false
   feedback = false
   campaigns = false
   managed_config = false
   remote_fetch = false
   backend_tools = false
   image_gen = false
   video_gen = false
   voice_mode = false
   web_fetch = false
   title_refresh = false

   [telemetry]
   trace_upload = false
   mixpanel_enabled = false

   [compat.claude]               # the owner's Claude setup is not the worker's
   skills = false
   rules = false
   agents = false
   hooks = false
   mcps = false

   [compat.cursor]
   hooks = false
   mcps = false

   [plugins]                     # grok finds Claude Code's plugins: disable each (`grok inspect`)
   disabled = ["<each plugin grok inspect lists>"]

   [subagents]
   max_concurrent = 1            # one model slot on the GPU
   limit_behavior = "queue"

   [subagents.toggle]            # the repo's relays must never start from a worker
   terra = false
   sol = false
   helium = false
   hydrogen = false
   qwen4 = false
   ```

3. Check with `grok inspect` in the repo: no login, the model listed, the plugins disabled, no
   MCP servers. A debug run (`RUST_LOG=debug GROK_LOG_FILE=/tmp/g.log grok -p hi`) shows every
   model call going to the server and nothing to `grok.com` (2026-12-10).

## The sandbox

Copy `templates/grok-worker.sandbox.toml` to `.agents/` (the same `writable_roots` as the Codex
file). Grok reads custom sandbox profiles only from `~/.grok/sandbox.toml`, which its own sandbox
write-protects, so the launcher writes a `rig-worker-<hash>` profile there each turn: grok's
`read-only` base with every top-level entry of the repo except `.git` writable, and the same for
each declared root that is a repo. Grok's `workspace` profile cannot keep `.git` closed on macOS
(a `read_only` entry inside the working folder stays writable, tested 2026-12-10), so this is how
`.git` stays closed. The cost: a turn cannot add a new file at a repo's root; a brief that needs
one says so and the driver adds it.

## Serving: the operator asks for the GPU

The server is a GPU job and is reserved like one, by the operator. The repo that owns the GPU host
provides a reservation command with `up`, `down` and `status` (worked example: tecmo-super-bowl
`tools/rented-gpu/qwen_serve.py` with `jobs/qwen-serve.json`):

- `up` reuses a server that answers, waits for one that is starting, or submits the serve job
  through vibes-scheduler for N hours (it ends itself then) and books the GPU in the main
  checkout's log, then waits up to 150 seconds for the model (about a minute from cached
  weights). Queued behind another GPU job, or still loading, it prints `starting: ...` and exits
  3: run it again until `up: ...`.
- `down` stops it and books the GPU free; `status` only reads.

**Process (owner, 2026-12-10):** the operator asks for the server ("start the qwen4 server"),
and the agent they asked runs `up`, and `down` when they say. An agent about to send qwen4 work
with no server asks the operator first. The relay only runs `status`. Auto mode refused a relay
running `up` as a subagent taking shared hardware, allow rule or not (2026-12-10), and that matches
the GPU's place on the stop list.

## The relay

Copy `templates/relay-agent.claude.md` to `.claude/agents/qwen4.md`, as for the others, and:

- the description says what it is for (well-specified work: mechanical edits, code mods, checks
  against the code), that it is high by default with `effort: low` or `effort: xhigh` as a
  brief's first line, and that it needs the server the operator asks for;
- step 2 runs the repo's `status` first; when the model is not served it replies
  `qwen4 server not running: ask the operator to start it (...), then send this again.` and stops.
  It never runs `up` or `down`. Then `rig_core.worker qwen-high` (`qwen-low` / `qwen-xhigh` from
  the first line; later turns keep the first turn's name);
- the settings file named is `.agents/grok-worker.sandbox.toml`; the status line says `qwen4`.

## Probe

Step 4 of [onboarding.md](onboarding.md) with `qwen-high`, after `up`. Measured 2026-12-10: a
read-only turn in 7.5 s, an edit-and-test turn in 23 s, `git add` refused at `.git/index.lock`.
