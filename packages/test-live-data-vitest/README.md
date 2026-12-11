# @heygrady/test-live-data-vitest

A Vitest setup file: fast tests never read live data (an archive drive, a live store, the Hugging
Face cache). The TypeScript twin of the pytest plugin in `packages/test-live-data`; both read the
same declaration, so a repo lists its roots once. Until a repo declares roots the live-data part
does nothing; the process part (no real child process in a fast test) is on once wired.

```toml
# pyproject.toml at the repo root: the one home of the roots, for pytest and Vitest alike
[tool.pytest.ini_options]
live_data_roots = [".archive", ".local/store", "/Volumes/Archive", "~/.cache/huggingface", "$HF_HOME"]
live_data_baseline = "live-data-baseline.txt"  # optional: offenders still burning down
```

```ts
// vite.config.ts
test: {
  setupFiles: ["@heygrady/test-live-data-vitest/setup"],
  tags: [{ name: "live_data", description: "reads live data; slow tier only" }],
}
```

- A test that reads, stats, lists, opens or writes a path under a root through `node:fs`,
  `node:fs/promises` or `node:sqlite` fails, naming the test and the path, even when the code
  swallows the error.
- A test in the slow tier (`*.slow_test.ts` or `*.slow.test.ts`, a project named `slow`, or a
  `slow` tag) tagged `live_data` may read it; `live_data` outside the slow tier fails the test.
- Each baseline line is a test id (`<file from the root> > <suite> > <test>`) that may still read
  live data; one that no longer does is printed at the end of its file, to come out of the file.
- A repo with no `pyproject.toml` declaration may `provide` the same keys in its Vitest config
  (`test.provide: { live_data_roots: [...], live_data_baseline: "..." }`); both at once is an error.

- A fast test that calls `node:child_process` `spawn`, `exec`, `execFile` (each with its `Sync`)
  or `fork` fails, naming the test and the call. Slow-tier tests are exempt; `process_baseline`
  in the same table works as the live-data baseline; `process_guard = false` (or `provide`, or
  `VIBES_TEST_PROCESS_GUARD=0`) turns just this part off.

## What's here

- `./setup`: the setup file (the entry a repo wires).
- `startGuard(root, provided)`: read the declaration and wrap the filesystem; undefined when none.
- `readDeclaration`, `rootPrefixes`, `readBaseline`: the declaration, its absolute prefixes, the
  baseline ids.
- `Guard`, `LiveDataError`, `install`: the prefix match and the `fs`/`sqlite` wrappers.
- `startProcessGuard`, `ProcessGuard`, `installProcesses`, `readProcessSettings`: the process part.
- `testId`, `isSlow`, `LIVE_DATA`, `SLOW`: a test's baseline id and its tier.

How it works and what it cannot see: [docs/](docs/test-live-data-vitest.md).
