# The machine check (`src/machine/`, `repo-doctor machine`)

What the agent CLIs keep on this machine, outside every repo. The storage doctor
([storage.md](storage.md)) is per repo; this runs once per machine. The policy (seven days, how each
tool is limited, what is never touched) is the `disk-upkeep` skill's
`references/agent-cli-state.md`.

## The check

`repo-doctor machine` measures the folders and Codex's two history databases, says how much is older
than seven days, and warns (exit 0; `--json` for programs):

| Rule | When |
| --- | --- |
| `machine-over-size` | Claude sessions, agy or either Codex database over 3 GiB; Claude's temp folder over 5; Codex rollouts or Grok over 1. A database counts what is used inside it |
| `machine-retention` | Claude's `cleanupPeriodDays` or Grok's `cleanup_ttl_days` is missing or over 7 |

A tool that is not on the machine has no row.

## The prune

`--prune` lists, `--prune --apply` deletes. It exits 1 only when a step failed.

- **agy** (`agy.ts`): `agy conversations clean --older-than 7d`. Then, for each conversation agy has
  dropped, the transcript copies it left in `brain/<id>/.system_generated`. A file an agent made in
  `brain/<id>` stays, and the folder is counted.
- **Codex** (`codex.ts`): `codex delete --force <id>`, oldest first, at most 500 a run (`--codex-max`).
  Measured 2026-12-21: 0.5 s each. Ids come from a read-only query. A thread stays when it is pinned,
  named or open in a process, or when anything it spawned is recent, pinned or named, because Codex's
  delete takes those with it. Each is looked up again just before its delete. Ten refusals in a row
  stop the run. The cap suits a day's worth (about 140 at most before mining calls stopped saving). **A
  backlog is cleared once, not a day at a time**: one `codex app-server` process taking `thread/delete`
  calls one after another, each answered before the next, does 4 a second (40,000 in about 3 hours,
  2026-12-21), with the same rules for what stays.
- **Claude's temp folder** (`claude-temp.ts`): listed only, unless `--claude-temp` is given too. A
  session folder may go when nothing in it was written for seven days, no process has a file open
  there, and no listed session owns it. A checkout inside it must have no uncommitted work, no commit
  that is only there, and no ignored file its tools would not make again. A worktree goes through
  `git worktree remove`. Anything that is not a session folder is counted and left.

## Design goals (the tests check these)

- **Logic over one interface.** `Machine` (`system.ts`) holds every command and file operation; the
  tests hand in a scripted one, so none runs a command. The folder walk alone is tested on a small
  temp folder: it never follows a link, and a part it cannot read makes the folder "just written".
- **Doubt keeps.** No list of open files, a database of another shape, or git not answering: nothing
  is deleted.
- **The tools delete, not this.** No database file is ever opened for writing.
