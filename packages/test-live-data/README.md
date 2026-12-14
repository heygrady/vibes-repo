# test-live-data

A pytest plugin: fast tests never read live data (an archive drive, a live store) and never start
a real process. The live-data part waits for the repo's roots; the process part is on once
installed.

```toml
[dependency-groups]
dev = ["vibes-test-live-data"]  # a git source pinned to test-live-data@<version>

[tool.pytest.ini_options]
live_data_roots = [".archive", ".local/store", "/Volumes/Archive", "~/.cache/huggingface", "$HF_HOME"]
live_data_baseline = "live-data-baseline.txt"  # optional: offenders still burning down
process_baseline = "process-baseline.txt"  # optional: tests that still start a process
# process_guard = false  # turns the process part off (or VIBES_TEST_PROCESS_GUARD=0)
disk_baseline = "disk-baseline.txt"  # tests that still write files (VIBES_TEST_DISK_GUARD=record)
disk_guard = true  # opt in once the baseline is recorded (off by default)
```

- A fast test that opens, stats, lists or connects to a path under a root fails, naming the path.
- A root may start with `~` or name `$VAR`; a root whose variable is unset is skipped. List the
  Hugging Face cache (`~/.cache/huggingface`, `$HF_HOME`): tests never load an HF model or
  tokenizer; they stub it at the boundary.
- `@pytest.mark.slow` together with `@pytest.mark.live_data` lets a justified real-data test read
  it; `live_data` alone is a usage error.
- Each baseline line is a test id that may still read live data; a baselined test that no longer
  does is listed at the end of the run, to come out of the file.

- A fast test that starts a process (`subprocess.Popen` and so `run`/`check_output`/`call`,
  `os.system`, `os.posix_spawn*`, `os.fork`/`exec*`, `asyncio.create_subprocess_*`,
  multiprocessing's spawn) fails, naming the call. Put the process behind a port of ours (domain methods, not argv) and inject `Mock(spec=Port)`
  or a fake; never patch `subprocess` or `os` (test-doctor skill, Zero infrastructure in tests, move 3), or make it
  a command. Tests marked `slow` and tests using `pytester` are exempt; `process_baseline` works
  as the live-data baseline does.

- **Disk guard (opt-in, owner 2026-12-13; zero exemptions):** a fast test that asks for `tmp_path`/`tmpdir` (or
  their factories), opens a file for writing, or creates, renames, removes or links a path fails,
  naming the call. Make the file system disappear or delete the test (test-doctor skill,
  Zero infrastructure in tests). No marker exempts a test (owner 2026-12-13: "Do not write tests
  that touch a filesystem, a database, a network, or a subprocess ... Delete it instead"); only
  `pytester` runs are exempt.
  Adopt it: `VIBES_TEST_DISK_GUARD=record` runs the suite and writes every offender to
  `disk_baseline`, then `disk_guard = true`; a baselined test that no longer writes is listed at
  the end. `VIBES_TEST_DISK_GUARD=0` turns it off.

## What's here

- `vibes_test_live_data`: the plugin (loaded through its `pytest11` entry point).
- `vibes_test_live_data.processes`: the process guard.

How it works: [docs/](docs/test-live-data.md).
