# Agent-CLI state

This reference owns the history that agent CLIs keep on a machine: Claude Code, Codex, agy and Grok.
No repo owns those folders and they grow with every session. It teaches how each is kept to seven
days (owner, 2026-12-21: "We don't need history more than 7 days ago"), and what is never touched.

- **Disk-warning burndown path:** read [SKILL.md](../SKILL.md) when running a burndown.
- **Agents' temp files:** read [agent-temp.md](agent-temp.md) for `/private/tmp/claude-<uid>`.
- **Machine disk survey:** read [survey.md](survey.md) when running a read-only machine-wide
  survey.

## Check and prune

`yarn repo-doctor machine` reports, for this machine, what each tool keeps, how much of it is over
seven days old, and a retention setting that is missing. Warnings only, exit 0.

`yarn repo-doctor machine --prune` lists what would go; `--apply` deletes it through the tools' own
commands. [scripts/daily-expire.sh](../scripts/daily-expire.sh) runs it once a day where it is
installed.

## How each tool is kept to seven days

Prefer the tool's setting, then its own command, then a careful prune.

| Tool | What limits it | Details |
| --- | --- | --- |
| Claude Code | `cleanupPeriodDays: 7` in `~/.claude/settings.json` | its own sweep, after a session starts; it takes the session's scratchpad too, and keeps memory files |
| Grok | `[storage] cleanup_ttl_days = 7` in `~/.grok/config.toml` | its own sweep, for sessions started from the shell only |
| agy | `agy conversations clean --older-than 7d` | no setting since 1.5.15; it leaves transcript copies in `brain/<id>/.system_generated`, which the prune takes once the conversation is gone |
| Codex | `codex delete --force <id>` per thread | no setting; the prune deletes up to 500 threads a run, about four minutes |

**Codex's databases do not shrink.** `state_*.sqlite` and `thread_history_*.sqlite` hold nearly all of
its history (10 GB on 2026-12-21; the rollout files were 0.2 GB). A delete frees pages inside them,
which Codex reuses. The check judges them by what is used inside.

## Mining calls save nothing

A bulk call that nobody will resume leaves no session. rig-core does this for every reviewer; any
other script follows the same table.

| Tool | One call |
| --- | --- |
| Claude Code | `claude -p --no-session-persistence` |
| Codex | `codex exec --ephemeral`, or `thread_start(ephemeral=True)` in the SDK |
| agy | no switch: `agy conversations clean -y <conversation_id>` once no later turn can come |
| Grok | no switch: `grok sessions delete <id>` |

A run that must resume its session keeps it until its last turn, then deletes it the same way.

## Never

- **Edit, vacuum or delete a tool's database.** The tool holds it open (owner, 2026-11-07: "those
  databases can stay").
- **Delete one part of a session by hand** while the tool still has it: a Codex rollout, an agy `.db`
  or `brain/<id>`. The rest stays behind as rows nothing cleans.
- **`claude purge`.** It deletes auto memory with the transcripts, and it is not an age prune.
- **Credentials, settings, memory, skills, plugins**, Claude's `jobs/` and `daemon/`, and Codex's
  `generated_images/`.
- **The Claude desktop app's sessions**: do not set `desktopSessionCleanupPeriodDays`.
