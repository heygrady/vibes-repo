# Agent-CLI state

This reference owns the rules for agent-CLI state directories (`~/.codex`,
`~/.gemini/antigravity-cli`, `~/.claude/projects`) in `disk-upkeep`. It exists because headless
agent runs grow these directories with every thread, and teaches how to keep them bounded without
corrupting live databases.

- **Disk-warning burndown path:** read [SKILL.md](../SKILL.md) when running a burndown.
- **Machine disk survey:** read [survey.md](survey.md) when running a read-only machine-wide
  survey.

## Rules

Headless agent runs grow `~/.codex` (`sessions/`, `state_*.sqlite`, `thread_history_*.sqlite`),
`~/.gemini/antigravity-cli`, and `~/.claude/projects` with every thread (`agy-jobs` skill).

- **Never edit, vacuum, or delete an app's live database.** The app holds it open, so a hand edit
  corrupts it or is undone. Codex's databases stay (owner, 2026-11-07: "those databases can
  stay").
- **Mining threads persist nothing.** Run them ephemeral (`codex exec --ephemeral`), or delete each
  thread after its answer through the app's CLI (`codex delete --force <id>`). This is a fix on
  the producer's track, not a cleanup.
- **Claude headless runs** use `--no-session-persistence`, or (when a diagnostic resume follows)
  remove their own transcript project on release. `~/.claude/projects` retention is
  `cleanupPeriodDays` (14 since 2026-11-11).
- **agy** has no ephemeral flag or delete command: a gap.
- **History files the app has finished with are scratch:** prune them by age with the repo's tool
  or the app's own command.
