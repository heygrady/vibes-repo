# Agents' temp files

This reference owns the temp folders agent sessions write outside every repo. It exists because no
repo's storage doctor, lease or `storage:expire` reaches them. It teaches how to measure them, what
empties them, what to clean yourself, and what to do about another session's folder.

- **The disk-warning path and the free-space floor:** read [SKILL.md](../SKILL.md).
- **`$TMPDIR` and `/private/var/folders` leaks:** read [machine-leaks.md](machine-leaks.md).
- **Agent-CLI state (`~/.claude/projects`, `~/.codex`):** read [agent-cli-state.md](agent-cli-state.md).

## Where they are

Claude Code: `/private/tmp/claude-<uid>/s/<session>/scratchpad`, and
`/private/tmp/claude-<uid>/<project>/<session>/` for task output and older scratchpads. Another rig's
scratch folder follows the same rules.

## What empties them

- **macOS**, every midnight (`/usr/libexec/tmp_cleaner`): any file under `/tmp` not read, written or
  changed for three days, and then the empty folders. It looks at files one by one, so an idle
  checkout loses files while its folders stay. **Work left there is not safe past three days.**
- **Claude Code's own sweep**: a session's scratchpad goes with its transcript, after
  `cleanupPeriodDays` ([agent-cli-state.md](agent-cli-state.md)).

So old folders are rarely the problem. A folder over a gigabyte is nearly always a few days old, and
only the session that made it can remove it sooner.

## Measure

At every disk check, and before the final report of a job that used the scratchpad:

```sh
cd /private/tmp/claude-$(id -u) && du -sh . && du -sk s/*/scratchpad/* ./*/*/scratchpad/* 2>/dev/null | sort -rn | head -20
```

`yarn repo-doctor machine` warns past 5 GiB, and `yarn repo-doctor machine --prune` lists the big
folders with their last write and why each stays.

On 2026-12-21 this was 13 GB while free space fell from 27 to 22 GB and the repos' own folders were
being cleaned: an `example-legacy` worktree with 6 GB of local job output, virtual environments, downloads.

## Keep it small

- **Remove as you go.** A checkout, worktree, environment, download or job output goes as soon as the
  step that needed it ends. A git worktree goes with `git worktree remove`, not `rm`.
- **Nothing lasting lives there.** A reboot or a cleanup may empty it. A result worth keeping goes to
  its product's home (Drive, `google-drive` skill) or `.local/work/<name>` with an `asset.json`.
- **Point caches at the shared one.** A checkout whose config has a relative cache (`example-legacy`:
  `cache-dir = ".local/cache/uv"`) builds its own copy: set `UV_CACHE_DIR` to the main checkout's.
- **Jobs on this Mac** (the scheduler's `local` host) write environments, runs and a Drive cache under
  the checkout's `.local/jobs/`. Prefer the 5090. `vibes-scheduler clean --older-than 7d --host <name>`
  clears what is a week old, and the daily clean-up runs it.
- **Over 1 GB at once?** Check `df -h /` first (the 15 GiB floor) and say so in the day's log.

## Another session's folder

1. **Live?** `lsof -n | grep claude-<uid>/s/<session>`, a write in the last 12 hours, or a listed
   session means live: tell that session the size and path, and touch nothing.
2. **Idle:** look inside, then give the owner a row per folder: path, size, what it is, how it is
   rebuilt. Delete on the owner's yes. Save anything that is not rebuildable to Drive first.
3. **Idle for seven days:** on the owner's yes, `yarn repo-doctor machine --prune --apply
   --claude-temp` takes them. It keeps a folder with an open file, a live session, uncommitted or
   unpushed work, or anything it cannot read, and says why. The daily clean-up leaves these alone.
