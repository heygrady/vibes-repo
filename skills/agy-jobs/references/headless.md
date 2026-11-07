# agy headless mode: the flags and shapes that matter for jobs

From agy's own docs (antigravity.google/docs/cli/headless, /permissions, /settings, /credits),
read 2026-11-07, agy 1.5.3. Check `agy --help` and `agy changelog` when the version moves.

## Flags

| Flag | For jobs |
| --- | --- |
| `-p`, `--print` | one prompt, non-interactive; the response on stdout, diagnostics on stderr |
| `--output-format stream-json` | `init`, `step_update` (tool steps with `tool_info`), `result` events |
| `--json-schema` | schema string or file; the parsed answer in `structured_output` |
| `--model` | a slug from `agy models`; an unknown slug exits 1 instead of falling back |
| `--effort` | low, medium, high (the slug's suffix says the same) |
| `--settings` | a settings.json object for this call only, never saved |
| `--sandbox` | terminal sandbox on (commands are denied anyway) |
| `--disable-slash-commands` | no slash command or skill expansion in the prompt |
| `--print-timeout` | a limit per call; `finished_reason: print_timeout` marks a partial answer |
| `--conversation ID` | a later turn on a call's thread (the diagnostic turn), same folder |
| `--input-format stream-json` | many turns in one process; text blocks only, needs stream-json out |
| `--dangerously-skip-permissions` | never for jobs: it approves every tool |

## Result envelope

`conversation_id`, `status` (SUCCESS, ERROR, CANCELED, INTERRUPTED, INVALID, WAITING, RUNNING),
`response` (text; with a schema, the same payload as a string), `structured_output`,
`json_schema`, `duration_seconds`, `num_turns`, `usage` (`input_tokens`, `output_tokens`,
`thinking_tokens`, `cache_read_tokens`, `total_tokens`), `finished_reason` (only when a turn
ended early), `error` (only on failure).

## Permissions

Rules are `action(target)` in `permissions.allow`, `ask` and `deny`; deny beats ask beats allow.
Actions: `read_file`, `write_file`, `read_url`, `execute_url`, `command`, `unsandboxed`
(business accounts only), `mcp`; `*` matches every target of an action. Denying a read denies the
write; allowing a write allows the read. Inside the workspace, reads and writes are allowed by
default; in headless mode an action that would ask is soft-denied (the run goes on, a notice on
stderr).

`toolPermission` presets: `request-review` (asks before write, bash, web and MCP),
`proceed-in-sandbox` (runs sandboxed commands without asking: the reason a job ran Python and
git), `always-proceed`, `strict` (asks before every action, reads included).

## Settings that matter

`allowNonWorkspaceAccess` (false for jobs), `useG1Credits` (AI credits past the plan's quota:
false), `toolPermission`, `permissions`, `enableTerminalSandbox`.
