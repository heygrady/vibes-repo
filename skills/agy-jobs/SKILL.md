---
name: agy-jobs
description: Running agy (the Antigravity CLI, Gemini) as a headless worker on a signed-in, quota-based account (no API keys) - the safe execution space shared with codex (a fresh folder holding only the job's files, per-call settings that deny every tool the job does not need, keys stripped, AI credits off), how pictures reach the model, stream-json output and the per-call tool audit, structured output and its stale follow-up trap, effort and thinking cost, the quota and one stream, the state agy keeps in ~/.gemini, the budget per call and its red flags, and the one-batch smoke before any run. Use when a script, label rig or reviewer calls agy or codex, "run gemini on this", "use agy for the bakeoff", an agy call is slow or burns quota, a reviewer ran commands or touched files it should not, or before the first agy run in a repo.
---

# agy jobs

agy is not a model API. In print mode (`agy -p`) it is a **coding agent**: it can list folders,
read and write files, run commands, browse and call MCP tools, and every tool call is another
model call over the whole context. A job that only needs the model to look at a packet and answer
must be run so the agent cannot do anything else. Owner, 2026-11-07: "We need some kind of safe
execution space for codex and agy."

What went wrong the first time (football-scans, 2026-11-07), so it is not repeated: a ten-picture
labelling batch took 21 model calls and 3 to 4 minutes, reading about 450k cached tokens, because
the agent listed its folder, opened the pictures one tool call at a time, cropped and zoomed them
with Python, tried `pytesseract`, wrote to `/tmp` and ran `git status`. It inherited the user's
interactive settings (commands auto-run in the sandbox, reads outside the workspace allowed, an
allow list that included `git commit`). Two full rounds then ran in parallel on that setup before
anyone looked at a single call. With the fixes below the same batch is 2 model calls and 20 to
110 seconds.

**A lapse in policy, not only a bug.** Owner, 2026-11-07: "We should know how long we want it to
take, tiptoe and watch it until we trust it ... Not checking something foundational or
establishing our expected contract ... was a lapse in policy." The runtime that carries a job to
the model (agy's CLI here, Codex's CLI or SDK elsewhere) is its own domain, with its own
mechanics. Lumped under "a reviewer", it was a hidden domain; with no owner, a shadow one. The fix
is a habit, before any agy job:

1. **Write the contract first**: model calls, seconds, tokens per batch, what it may touch, how
   batches are scheduled (the budget table below is the starting point).
2. **Tiptoe**: one batch, measured against the contract; then a few, still watched.
3. **Trust and move on** once it holds, with the runner's checks keeping it there. A slow or
   oversized batch is a runtime bug until shown otherwise, however good its answers look.

vibes-model label-rig `references/reviewer-runtimes.md` has the general rule. vibes-model ticket
`261107-rig-core-agy-runtime` has the SDK path (`google-antigravity`, read-only by default), which
may be smoother than driving the CLI.

## The CLI is required (2026-11-07)

agy's Python SDK (`google-antigravity` 0.1.23) authenticates only with a Gemini API key or
Vertex AI: its `GeminiAPIEndpoint` refuses to start without `GEMINI_API_KEY`, and the docs offer
Google-account sign-in only in the app and the CLI. Keys are never used (Quota and pace), so
every agy job drives the CLI, with the fences below. Codex is the other way round: its SDK runs
on the ChatGPT sign-in, so Codex jobs use the SDK (vibes-model rig-core `providers.codex`, with
its machine fence profile), not `codex exec`. Next for agy (owner, 2026-11-07): our own job
server over the CLI, modelled on Codex's app-server contract.

## The safe execution space (agy and codex)

Every call, whichever CLI:

1. **A fresh empty folder** holding only the job's files (`rig_core.providers.isolated`), as the
   working directory. Never the repo, never a folder with notes, keys or other jobs' files: the
   agent reads what is next to it and the repo's own instruction files load into every call.
2. **Keys stripped from the environment.** A signed-in account uses its cached login
   (`~/.gemini/antigravity-cli`, `~/.codex`); an API key in the environment silently switches the
   call to that key's billing. agy: `GEMINI_API_KEY`, `GOOGLE_API_KEY`,
   `GOOGLE_APPLICATION_CREDENTIALS`, `GOOGLE_GENAI_USE_VERTEXAI` (rig-core `AGY_KEYS`).
3. **Per-call settings that deny every tool the job does not need**, so the user's own settings
   never decide what a job may do (they are written for interactive coding):
   - agy: `--settings` with a JSON object, never saved:

     ```json
     {
       "toolPermission": "request-review",
       "allowNonWorkspaceAccess": false,
       "useG1Credits": false,
       "permissions": {
         "deny": ["command(*)", "write_file(*)", "read_url(*)", "execute_url(*)", "mcp(*)"]
       }
     }
     ```

     Deny beats ask and allow, whatever the user's allow list holds. Reading files inside the
     folder stays allowed (pictures need it). Add `--sandbox` and `--disable-slash-commands`.
   - codex: `exec` with `-c approval_policy="never"`, `-c sandbox_mode="read-only"`,
     `-c web_search="disabled"`, `--ignore-user-config`, `--ignore-rules`,
     `--skip-git-repo-check`, the schema file written outside the folder.
4. **Audit every call** (agy): read the tool steps from `--output-format stream-json` and fail the
   call on anything but reading a file inside its own folder (rig-core `parse_agy_events`,
   `audit`; the reply's `tools` lists every step). A call that broke out is an error, never a
   label.
5. **AI credits off** (`useG1Credits: false`): credits are paid use past the plan's quota. Turning
   them on is spending money, on the stop list.

## Pictures

- `--input-format stream-json` takes **text blocks only**; print mode cannot attach a picture. A
  `@name` line is a mention: the agent opens the file with its read tool, and each read is a
  step.
- Tell it to open them all at once: "Open every picture listed below with your file-reading tool,
  all of them in one step, then answer. Do not run commands, write files or browse." That makes
  a batch two model calls: one that opens the pictures, one that answers.
- agy caps pictures at 2,000 px a side and may send large PNGs as JPEG: render near that size and
  no larger.
- `agy acp` (the Agent Client Protocol server) takes pictures inline in the prompt, one model call,
  but has no `--json-schema`: a candidate when the two-call shape is not enough, not the default.

## Output, schema and follow-up turns

- `--output-format stream-json`: one `init` event (tools, permission mode), `step_update` events
  (tool steps carry `tool_info` with the call and its result), one `result` event shaped like the
  `json` envelope (`status`, `response`, `structured_output`, `usage`, `conversation_id`,
  `finished_reason` when a turn ended early).
- `--json-schema` enforces the answer; check `status == "SUCCESS"` and validate again in the
  handler anyway. `finished_reason: print_timeout` means a partial answer: an error, not a label.
- **Stale structured output**: on a `--conversation` turn (the diagnostic turn), when the model
  answers in prose, agy still reports `SUCCESS` and hands back the **first** turn's
  `structured_output`. Compare it to the first turn's answer; take the turn's JSON from `response`
  when it is there, else ask once more for JSON only, else mark the turn an error
  (rig-core `Agy.follow`). On 2026-11-07 this silently ate 3 of 5 diagnostic turns.
- Usage in a stream-json session is cumulative over the session; per call in print mode.

## Model, effort and cost

- The model slug carries the effort (`gemini-3.8-flash-low`, `-medium`, `-high`); `--effort` sets
  it too. Thinking tokens are most of the cost: medium thought 10k to 27k tokens a ten-picture
  batch. Calibrate at the lowest effort first and move up only when calibration says so
  (label-rig, tiers).
- Each print-mode call starts a process and sends agy's own system prompt and tool list, about
  10k input tokens before the packet.
- The prompt goes on the command line (`--print`): keep it well under the OS argument limit (1 MB
  on macOS) and remember it shows in `ps`.

## Quota and pace

**Hard policy** (owner, 2026-11-07): "normal auth, regular account quota, never api tokens or
overage. No way. We're intending to stay within usage quota per 5 hours and per week." No API
key, no AI credits, no overage, ever, on agy, codex or claude. Jobs strip keys and pin credits off
per call; a job that finds credits on refuses to run.

- A signed-in account runs on its plan's quota. **One stream** per account; never two runs in
  parallel to save time, and never a full round to test a fix. Different accounts (agy, codex,
  claude) may run side by side.
- Read the quota from the tools themselves, before and after every run, and say in the ticket how
  much a round used:
  - **agy**: `agy -p /usage --output-format json` (the CLI answers it; no model call):
    `command.data.groups[].buckets[]` with `window` (five-hour, weekly), `remaining_fraction` and
    `reset_time`, per model group ("Gemini Models" for flash). Run it as its own call, never
    inside a stream-json session.
  - **codex**: no usage command; every call writes `rate_limits` into its session log
    (`~/.codex/sessions/**/rollout-*.jsonl`, `token_count` events): `primary`/`secondary` with
    `used_percent`, `window_minutes` and `resets_at`, and `credits` (`has_credits` must be false).
    Some plans carry only the weekly window.
  - **claude**: `claude -p /usage --output-format json` (the CLI answers it; no model call):
    the session (five-hour) and weekly windows as text in `result`, and it must say "using your
    subscription". A Claude Agent SDK call also emits `RateLimitEvent`s (`utilization`,
    `rate_limit_type`; `overage` must never appear). Subagents share the session's plan.
- vibes-model rig-core does this per run (`rig_core.quota`): it refuses to start with under 15%
  left in any window (`FLOOR`) or with codex credits on, and appends the windows before and after
  to the run's `quota.jsonl`.
- `--print-timeout` (10m) and a process timeout on every call; a timed-out call is an error,
  never retried without a diagnosed fix.

## Budget per call and red flags

From the agy audit and `usage` (ten pictures, flash at medium, 2026-11-07):

| Measure | Healthy | Red flag: stop and look |
| --- | --- | --- |
| Model calls | 2 | more than 3 |
| Tool steps | one read per picture, all inside the folder | any command, write, URL, or a path outside |
| Seconds | 20 to 110 | over 120 |
| Cached input read | 20k to 40k | over 100k (the agent is looping) |
| Thinking tokens | under 15k | over 20k at low or medium |

## Smoke first, always

Before any run, and after any change to the call, the packet or the agy version: **one** batch,
then read its audit, usage and answer. Only then the round. A fix is tested with one batch, never
with a round (2026-11-07: a full test round spent quota to show what its first batch had already
shown).

## What agy keeps

- **Global rules load into every call**, label jobs too: `~/.gemini/GEMINI.md` (where
  "Gemini Added Memories" are saved), `~/.gemini/AGENTS.md`, `~/.gemini/config/GEMINI.md` and
  `AGENTS.md`. A memory from another project in there is a machine misconfiguration (owner,
  2026-11-07: "we need to manage that file for our purposes"). The policy:
  - the always-on global files stay **empty**; back one up (`GEMINI.md.<date>.bak`) before
    emptying it;
  - memories move to **modular rules**, `~/.gemini/config/rules/<name>.md` with frontmatter
    `trigger: model_decision` and a `description` naming the project they are for: agy injects
    only the path and description, and the model reads the file only when its work matches;
  - a job's own instructions travel in its prompt, never in a global file;
  - the smoke checks the global files are empty and flags any that are not (rig-core ticket
    `261107-rig-core-agy-runtime`). An agy memory saved later lands in `GEMINI.md` again, so the
    check runs before each run, not once.
- Every call is saved under `~/.gemini/antigravity-cli/` (`conversations/`, `brain/`,
  `implicit/`), packet text and pictures included. It is agy's own history, not ours: never treat
  it as storage, never delete it without the owner's word, and keep packets free of anything
  that should not sit there (credentials, other people's private data).
- The user's `settings.json` (`trustedWorkspaces`, `permissions`, `toolPermission`) is for
  interactive work. Jobs override it per call and never write to it.
- **A workspace agent does not restrict print mode.** `.agents/agents/<name>.md` with
  `tools: [view_file]` and `--agent <name>` is selected, but the model still had every tool (it
  called `manage_task`; the audit caught it, 2026-11-07). Restrict with `--settings` denies and
  the audit, not an agent file.

## Checklist for a new agy job

1. Fresh folder with only the job's files; keys stripped; per-call deny settings; credits off.
2. stream-json output, the tool audit on, `--json-schema`, a timeout.
3. Pictures opened in one step; sizes under 2,000 px.
4. One-batch smoke: model calls, tool steps, seconds, cached input, thinking, the answer.
5. One stream; the quota checked before and after; the round's usage in the ticket.
6. Global rule files empty; no key, credit or overage anywhere in the path.

Provider code that does all of this: vibes-model `packages/rig-core/src/rig_core/providers.py`
(`Agy`, `Codex`, `isolated`, `clean_env`, `AGY_SETTINGS`, `parse_agy_events`, `audit`). Per-flag
detail from agy's own docs: [references/headless.md](references/headless.md).
