---
name: agy-jobs
description: Running agy (the Antigravity CLI, Gemini) as a headless worker on a signed-in, quota-based account (no API keys) - the safe execution space shared with codex (a fresh folder holding only the job's files, per-call settings that deny every tool the job does not need, keys stripped, AI credits off), how pictures reach the model, stream-json output and the per-call tool audit, structured output and its stale follow-up trap, effort and thinking cost, the quota and one stream, the state agy keeps in ~/.gemini, the budget per call and its red flags, and the one-batch smoke before any run. Use when a script, label rig or reviewer calls agy or codex, "run gemini on this", "use agy for the bakeoff", an agy call is slow or burns quota, a reviewer ran commands or touched files it should not, or before the first agy run in a repo.
---

# agy jobs

This skill owns running `agy` (the Antigravity CLI, Gemini) as a headless, quota-based worker in a
safe execution space without API keys or overage. It teaches the runtime contract, fencing, picture
handling, output parsing, cost controls, and smoke testing.

- Read [references/headless.md](references/headless.md) when you need per-flag, permission, or
  result-envelope details from `agy`'s docs.
- Read [references/state.md](references/state.md) when checking global rules, modular rules, or
  `~/.gemini/antigravity-cli/` history bounds.
- Read [references/quota.md](references/quota.md) when reading or enforcing quota windows for `agy`,
  `codex`, or `claude`.

## Before any job: the runtime contract

`agy` is not a model API. In print mode (`agy -p`) it is a **coding agent**: it can list folders,
read and write files, run commands, browse, and call MCP tools, and every tool call is another
model call over the whole context. A job that only needs the model to look at a packet and answer
must be fenced so the agent cannot do anything else.

**The CLI is required.** `agy`'s Python SDK (`google-antigravity` 0.1.23) authenticates only with a
Gemini API key or Vertex AI: its `GeminiAPIEndpoint` refuses to start without `GEMINI_API_KEY`, and
the docs offer Google-account sign-in only in the app and the CLI. Because keys are never used,
every `agy` job drives the CLI with the fences below. Codex is the other way round: its SDK runs on
the ChatGPT sign-in, so Codex jobs use the SDK with a machine fence profile (e.g. `vibes-model`
`rig-core`'s `providers.codex`), not `codex exec`. Next for `agy` (owner, 2026-11-07): our own job
server over the CLI, modelled on Codex's app-server contract.

Before any `agy` job:

1. **Write the contract first**: model calls, seconds, tokens per batch, what it may touch, and how
   batches are scheduled (use the budget table below as the starting point).
2. **Tiptoe**: run one batch, measured against the contract; then a few, still watched.
3. **Trust and move on** once it holds, with the runner's checks keeping it there. A slow or
   oversized batch is a runtime bug until shown otherwise, however good its answers look.

## Safe execution space (agy and codex)

Apply all five rules on every call, whichever CLI:

1. **A fresh empty folder** holding only the job's files (e.g. `rig-core`'s `isolated`) as the
   working directory. Never use the repo or a folder with notes, keys, or other jobs' files: the
   agent reads what is next to it, and the repo's own instruction files load into every call.
2. **Keys stripped from the environment.** A signed-in account uses its cached login
   (`~/.gemini/antigravity-cli`, `~/.codex`); an API key in the environment silently switches the
   call to that key's billing. For `agy`, strip: `GEMINI_API_KEY`, `GOOGLE_API_KEY`,
   `GOOGLE_APPLICATION_CREDENTIALS`, `GOOGLE_GENAI_USE_VERTEXAI`.
3. **Per-call settings that deny every tool the job does not need**, so the user's own settings
   never decide what a job may do:
   - `agy`: pass `--settings` with a JSON object, never saved, plus `--sandbox` and
     `--disable-slash-commands`:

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
     folder stays allowed (pictures need it).
   - `codex`: `exec` with `-c approval_policy="never"`, `-c sandbox_mode="read-only"`,
     `-c web_search="disabled"`, `--ignore-user-config`, `--ignore-rules`,
     `--skip-git-repo-check`, and the schema file written outside the folder.
4. **Audit every call** (`agy`): read the tool steps from `--output-format stream-json` (the
   reply's `tools` lists every step) and fail the call on anything other than reading a file inside
   its own folder. A call that broke out is an error, never a label.
5. **AI credits off** (`useG1Credits: false`): credits are paid use past the plan's quota. Turning
   them on is spending money and is on the stop list.

## Pictures

- `--input-format stream-json` takes **text blocks only**; print mode cannot attach a picture. A
  `@name` line is a mention: the agent opens the file with its read tool, and each read is a step.
- Instruct it to open them all at once: "Open every picture listed below with your file-reading
  tool, all of them in one step, then answer. Do not run commands, write files or browse." That
  makes a batch two model calls: one that opens the pictures, one that answers.
- `agy` caps pictures at 2,000 px a side and may send large PNGs as JPEG: render near that size and
  no larger.
- `agy acp` (the Agent Client Protocol server) takes pictures inline in the prompt in one model
  call, but has no `--json-schema`: it is a candidate when the two-call shape is not enough, not
  the default.

## Output, schema, and follow-up turns

- `--output-format stream-json` emits: one `init` event (tools, permission mode), `step_update`
  events (tool steps carry `tool_info` with the call and its result), and one `result` event shaped
  like the `json` envelope (`status`, `response`, `structured_output`, `usage`, `conversation_id`,
  `finished_reason` when a turn ended early).
- `--json-schema` enforces the answer; check `status == "SUCCESS"` and validate again in the
  handler anyway. `finished_reason: print_timeout` means a partial answer: treat it as an error,
  not a label.
- **Stale structured output**: on a `--conversation` turn (the diagnostic turn), when the model
  answers in prose, `agy` still reports `SUCCESS` and hands back the **first** turn's
  `structured_output`. Compare it to the first turn's answer; take the turn's JSON from `response`
  when it is there, else ask once more for JSON only, else mark the turn an error.
- Usage in a `stream-json` session is cumulative over the session, and per call in print mode.

## Model, effort, and cost

- The model slug carries the effort (`gemini-helium-low`, `-medium`, `-high`, `-xhigh` — note
  `gemini-helium-*`, not `gemini-4-helium-*`; `agy models` lists them and `gemini-4-neon-*`). Legacy
  `gemini-4-hydrogen-*` is phased out in favor of Helium; never use Carbon (`gemini-4-carbon-*`),
  Argon, or any Gemini 3.x (`3.8/3.7/3.6 Flash`, `3.1 Pro`, `flash`, `flash_lite`, `pro`).
  `--effort` sets it too. Thinking tokens are most of the cost (medium thought 10k to 27k tokens on a ten-picture
  batch). Calibrate at the lowest effort first and move up only when calibration says so (e.g.
  `vibes-model`'s `label-rig` tiers).
- Each print-mode call starts a process and sends `agy`'s own system prompt and tool list, about
  10k input tokens before the packet.
- The prompt goes on the command line (`--print`): keep it well under the OS argument limit (1 MB
  on macOS) and remember it shows in `ps`.

## Quota, pace, and timeouts

**Hard policy** (owner, 2026-11-07): normal auth, regular account quota (staying within usage quota
per 5 hours and per week), never API tokens, AI credits, or overage, ever, on `agy`, `codex`, or
`claude`. Jobs strip keys and pin credits off per call; a job that finds credits on refuses to run.

- **One stream per account**: never run two jobs in parallel on the same account to save time, and
  never run a full round to test a fix. Different accounts (`agy`, `codex`, `claude`) may run side
  by side.
- Read the quota from the tools before and after every run, and record in the ticket how much a
  round used (see [references/quota.md](references/quota.md)).
- Set `--print-timeout` (10m) and a process timeout on every call; a timed-out call is an error,
  never retried without a diagnosed fix.

## Budget per call and red flags

From the `agy` audit and `usage` (ten pictures, medium effort on the old gemini-3.8-flash, 2026-11-07):

| Measure | Healthy | Red flag: stop and look |
| --- | --- | --- |
| Model calls | 2 | more than 3 |
| Tool steps | one read per picture, all inside the folder | any command, write, URL, or a path outside |
| Seconds | 20 to 110 | over 120 |
| Cached input read | 20k to 40k | over 100k (the agent is looping) |
| Thinking tokens | under 15k | over 20k at low or medium |

## Smoke first, always

Before any run, and after any change to the call, the packet, or the `agy` version: run **one**
batch, then read its audit, usage, and answer. Only then run the round. Test any fix with one
batch, never with a round.

## What agy keeps

Keep global rule files empty (memories become modular rules), leave `agy`'s own history under
`~/.gemini/antigravity-cli/` alone (never storage, never deleted without the owner), and override
the user's interactive settings per call without writing to them. See
[references/state.md](references/state.md) for the policy and bounds.

## Checklist for a new agy job

1. Fresh folder with only the job's files; keys stripped; per-call deny settings; credits off.
2. `stream-json` output, tool audit on, `--json-schema`, and a timeout.
3. Pictures opened in one step; sizes under 2,000 px.
4. One-batch smoke: check model calls, tool steps, seconds, cached input, thinking, and answer.
5. One stream; quota checked before and after; round's usage recorded in the ticket.
6. Global rule files empty; no key, credit, or overage anywhere in the path.

Reference implementation: `vibes-model` `packages/rig-core/src/rig_core/providers.py` (`Agy`,
`Codex`, `isolated`, `clean_env`, `AGY_SETTINGS`, `parse_agy_events`, `audit`, `Agy.follow`); its
SDK path for `agy` is `vibes-model` ticket `261107-rig-core-agy-runtime`.
