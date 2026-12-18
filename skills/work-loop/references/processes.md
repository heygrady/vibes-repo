# Processes a job spawns

Pools, servers and helpers a job starts belong to that job: it stops them when it ends. When one
outlives its job anyway, it is an orphan, and whoever finds it cleans it up, even if nobody
remembers starting it. Owner (2026-11-09), after football-scans found ten leftover Python
processes (a pool of eight workers 21 h old, an OCR server and resource trackers from a scratch
venv 12 days old, one needing `kill -9`): "always clean up orphaned processes that we find even
if we don't remember which agent created them".

Both halves are a **default**. A repo that keeps a long-lived process on purpose names it in its
`AGENTS.md` Rules (it joins the not-orphans list below); a repo that wants no sweep at all says so
there too (work-loop `references/choices.md`).

## Prevention: a job reaps what it spawns

This is the broad fix; the sweep below only catches what slips past it. A job that starts child
processes stops them on a normal exit, on an exception and on SIGINT or SIGTERM.

- **Python.** Scope pools with `with`: `with ProcessPoolExecutor(...) as pool:` or
  `with multiprocessing.Pool(...) as pool:` (its exit terminates the workers). A server the job
  starts (`subprocess.Popen`) goes in a `try`/`finally` that calls `terminate()`, then `wait(timeout)`,
  then `kill()`. Start it with `start_new_session=True` and stop it with
  `os.killpg(proc.pid, signal.SIGTERM)`, so its own children go too. `atexit` covers a child that
  outlives one function, but `atexit` does not run when a signal kills the process: install a
  SIGTERM handler that raises `SystemExit` so `finally` blocks and `atexit` run.
- **TypeScript (Node).** Keep the `ChildProcess` and kill it on the way out:
  `process.on("exit", () => child.kill())` (exit handlers are synchronous, which `kill` is), and
  for `SIGINT` and `SIGTERM` kill the child, then exit. A child started with `detached: true` leads
  its own process group; stop the group with `process.kill(-child.pid, "SIGTERM")`.
- **Shell.** A script that backgrounds work: `trap 'kill 0' EXIT` (every process in its group).
- **Tests.** A test that starts a server stops it in its teardown (a `yield` fixture, `afterAll`);
  e2e servers follow the `test-doctor` skill's tiers reference.
- **A server meant to outlive the job** (a model server several jobs share) is not the job's: it is
  a declared service, with a `BUSY` line while in use (work-loop step 1a) or a line in `AGENTS.md`.

## The session check

At the finish (work-loop step 6), before board upkeep so the log line lands in the commits:

1. Stop what your own session started (a watcher, a server, a background loop) unless the ticket
   says it keeps running, and say so in the report.
2. Look for this repo's orphans (the recipe below) and kill those that pass the orphan test.

A disk warning, a memory squeeze or a slow machine is also a good time to run the recipe.

**Worker turns** (another vendor's agent started through `rig_core.worker`): run
`uv run python -m rig_core.worker reap` and it ends any turn whose supervisor is gone; `status`
lists the rest. A live turn another session is waiting on is not yours to stop (`agent-workers`
skill, The launcher).

## The orphan test

A process is an orphan when both hold:

- **It is this repo's:** its command line or working directory is under the repo's tree, its
  `.venv` or another venv it made, or its scratch (`.local/scratch/`, a session scratchpad).
- **Its parent job or session is gone:** its parent pid is 1 (or its parent is an orphan of the
  same job, as pool workers under a stranded pool are), no job log for it was written in the last
  few minutes, and no open `BUSY` line (or the repo's own busy line, e.g. a `heavy busy` booking)
  in today's log names it.

The test already guards live work, so not knowing which agent made the process is not a reason to
keep it. When unsure whether a live process belongs to another active session in Rex, inspect its
pane read-only first ([hot-branch.md](hot-branch.md), Checking other sessions).

## Not orphans

Never killed by the sweep, whatever `ps` shows:

- the operator's dev server and anything else the operator started (their apps, a terminal they
  left running): the operator owns the dev servers (`toolchain` skill, commands);
- the agent CLIs themselves and their helpers (`claude`, `codex`, `agy`, their MCP servers);
- daemons the owner runs (a database server, Ollama, a sync client, a launchd service);
- anything with an open `BUSY` line, a live job loop (a queue loop whose log is fresh), and the
  processes the repo's `AGENTS.md` names as kept on purpose;
- another repo's processes, live or not: they are that repo's to clean; name them in your report.

## The recipe

```sh
repo=$(git rev-parse --show-toplevel)
ps -axo pid,ppid,pgid,etime,rss,command | awk -v r="$repo" 'NR == 1 || index($0, r)'
```

`ppid` 1 is the first sign; `etime` is the age (`1-03:12:40` is a day and three hours); `rss` is
the memory held, in KiB. A process whose command line does not name the repo (a pool worker
started as `python -c ...`) shows up by its parent: `pgrep -P <pid>` lists a process's children,
and `lsof -a -d cwd -p <pid>` shows where it runs.

Kill what passes the test: `kill -TERM <pids>` (or `kill -TERM -<pgid>` for a whole group), wait a
few seconds, then `kill -KILL` whatever `ps -p <pids>` still lists. Then one line in today's log:

```text
- Orphans: killed a multiprocessing pool (pids 4121-4129, 21 h, .venv), SIGKILL for 4130.
```

A kill the harness refuses is not worked around: put the command in the report for the owner
(`disk-upkeep` skill, The session's own leftovers).
