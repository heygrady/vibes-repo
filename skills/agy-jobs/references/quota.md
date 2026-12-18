# Quota checking and enforcement

This reference owns how to read and enforce account quota windows before and after headless runs
for `agy`, `codex`, and `claude`. Return to [SKILL.md](../SKILL.md) for the `agy` job path,
fencing, and call budgets.

## agy

Run `agy -p /usage --output-format json` (the CLI answers it with no model call) as its own call,
never inside a `stream-json` session.

- Inspect `command.data.groups[].buckets[]` with `window` (five-hour, weekly),
  `remaining_fraction`, and `reset_time`, per model group (`"Gemini Models"` for helium and neon; legacy hydrogen).

## codex

`codex` has no usage command; every call writes `rate_limits` into its session log
(`~/.codex/sessions/**/rollout-*.jsonl`, `token_count` events).

- Inspect `primary` and `secondary` with `used_percent`, `window_minutes`, and `resets_at`, plus
  `credits` (`has_credits` must be `false`).
- Some plans carry only the weekly window.

## claude

Run `claude -p /usage --output-format json` (the CLI answers it with no model call).

- Inspect the session (five-hour) and weekly windows as text in `result`; it must say
  `"using your subscription"`.
- A Claude Agent SDK call also emits `RateLimitEvent`s (`utilization`, `rate_limit_type`;
  `overage` must never appear). Subagents share the session's plan.

## Runner enforcement

A runner enforces quota per run (e.g. `rig-core`'s `rig_core.quota` and `quota.jsonl`):

- Refuse to start with little left in any window (e.g. under 15%) or with `codex` credits on.
- Append the windows before and after to the run's log.
