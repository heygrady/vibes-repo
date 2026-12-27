# The worker launcher and cleanup

This reference owns **`rig_core.worker` commands, turn duration, cleanup policy, and measuring
memory inside the sandbox**. It exists so agents can debug relays, clean up stale turns, and
measure memory when `/usr/bin/time -l` is blocked, and teaches the launcher CLI, turn limits,
cleanup rules, and `rig-core peak`.

- Read [SKILL.md](../SKILL.md) when spawning, selecting, or briefing a worker.
- Read [sandbox.md](sandbox.md) when a command is refused by the sandbox.

## Launcher commands

`rig_core.worker` (`example-models`, `packages/rig-core`; its docs have the guarantees) runs from the
repo root. The relays use the detached form for every turn:

```sh
uv run python -m rig_core.worker helium --brief brief.md --out result.json --detach [--thread <id>]
uv run python -m rig_core.worker wait --out result.json --seconds 150   # exit 0 done, 3 still running: call again
uv run python -m rig_core.worker stop --out result.json                 # end the turn and its processes
uv run python -m rig_core.worker status --dir <folder>                  # turns found by their state files
```

The result file has `response`, `thread`, `tools` (each tool step), `notices` (soft denials and
failed commands), `usage`, and `seconds`; a failed turn has `error` and the `thread`. Without
`--detach`, the command blocks until the turn ends (default limit 30 minutes), which is what the
labeller code uses. Call it yourself only to debug a relay.

## Turn duration and waiting

A turn's limit is 8 hours (the default and ceiling), unless `--minutes` says otherwise. The limit
is a guard against a hang, not a budget: a worker that finishes in two minutes costs two minutes.
The relay waits in rounds of 150 seconds for as long as the turn runs (the harness moves a
subagent's shell command to the background after 3 minutes, and the relay then loses the result);
a round that comes back `"running"` is normal.

Leave the default for any real work. Do not put a clock in the brief either (`"stop by minute 50"`).
Ask for a state file kept as it goes, so a turn that does end early loses nothing. A stuck turn is
stopped with `stop` once its state file shows it stuck, not pre-empted by a short limit.

## Cleanup policy

Cleaning up is the launcher's job, on a policy (the numbers live in rig-core's `worker/policy.py`):

| Case      | When                                                    | What happens                                                                               |
| --------- | ------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Limit     | The turn reaches its limit (8 h, the default and ceiling) | The supervisor ends the vendor's process group and writes a failed result with the thread id |
| Abandoned | Nobody has called `wait` on a running turn for 2 hours  | The same, with `abandoned: no wait for 2h`                                                 |
| Orphaned  | The supervisor is gone and the vendor's processes live  | `reap` ends them and writes `worker process died`; every new turn runs `reap` first        |
| Retention | A registry entry is older than 7 days                   | `reap` deletes it                                                                          |

Turns are listed in one registry (`~/.cache/rig-core/turns/`), so
`python -m rig_core.worker status` shows every turn on the machine and
`python -m rig_core.worker reap` cleans up without knowing where a turn was started. Nothing needs
a cron: the system cleans itself as it is used, and `reap` is one line in a session's leftovers
step (`work-loop`, Finish). A relay still never ends its reply while its turn is running. Result
and brief files at the caller's own paths are the caller's; a relay's temp folder goes with the
system's temp cleaning.

## Measuring memory inside the sandbox

`/usr/bin/time -l` is refused inside the sandbox. Use `uv run rig-core peak -- <command>`: it
passes the exit code through and prints the peak resident memory and wall time, which is what a
resource plan needs.
