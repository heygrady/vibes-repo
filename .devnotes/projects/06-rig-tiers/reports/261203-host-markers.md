# Host harness env markers (verified 2026-12-03)

- claude: `CLAUDECODE=1`. Seen in the local environment of a Claude Code session (2026-12-03).
- codex: `CODEX_THREAD_ID` (also `CODEX_CI`, `CODEX_SESSION_ID`, `CODEX_SANDBOX`). Seen by running `codex exec -m gpt-6-luna` and listing env names starting with CODEX (2026-12-03). rig-core tests `CODEX_THREAD_ID`.
- agy: `ANTIGRAVITY_AGENT` (also `ANTIGRAVITY_CONVERSATION_ID`, `ANTIGRAVITY_TRAJECTORY_ID`). Seen by running `agy -p='...' --model gemini-4-hydrogen-low` and listing env names containing AGY/ANTIGRAVITY/GEMINI (2026-12-03). rig-core tests `ANTIGRAVITY_AGENT`.
- Nested harnesses inherit the outer markers, so more than one can match; rig-core raises then (innermost is not knowable from env alone).
