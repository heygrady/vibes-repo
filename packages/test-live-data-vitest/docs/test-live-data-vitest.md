# The live-data guard for Vitest

The fast tier runs on every commit and in CI, where the archive drive is absent, slow (USB) or
somewhere else. A test whose result depends on whether that drive is mounted is not a test
(test-doctor skill). The pytest plugin (`packages/test-live-data`, `docs/test-live-data.md`)
makes the rule mechanical for Python; this setup file does the same for Vitest, with the same
words and the same declaration.

## One declaration

The single source of the roots is `[tool.pytest.ini_options]` in the repo root's `pyproject.toml`
(`live_data_roots`, `live_data_baseline`), the table pytest already reads. The setup file reads
it from the worker's working directory (the Vitest root). A repo with no pyproject declaration
may `provide` the same two keys in its Vitest config instead; declaring roots in both places is
an error, never a merge. No roots: the setup file wraps nothing and registers no hooks.

Roots expand as in Python: `~` and `$VAR` (or `${VAR}`) expand, a root whose variable is unset or
empty is skipped, a relative root resolves from the repo root, and a root that is a symlink also
guards its target (read with `readlink`, never by touching the drive).

## What it checks

`install` wraps the functions of `node:fs` (sync, callback and `fs.promises`) that take a path:
reads, stats, listings, opens, `exists`/`access`, streams, `realpath`/`readlink`, `watch`, and
the writes and moves (`writeFile`, `mkdir`, `rm`, `copyFile`, `cp`, `rename`, ...), each
argument that is a path; and `node:sqlite`'s `DatabaseSync` constructor. It then calls
`syncBuiltinESMExports`, so `import { readFileSync } from "node:fs"` sees the wrapper whenever it
was imported. While a test runs (`beforeEach` to `afterEach`), a call on a path under a root
throws a `LiveDataError` naming the test id, the call and the path. A test that catches it still
fails, in `afterEach`, unless it already failed. The match is on the absolute, normalized path
text (no `realpath`), cached per absolute path. The wrappers are installed once per worker, so a
non-isolated pool (`isolate: false`) only swaps the guard for the next file.

## What it cannot see

- **Other threads and processes.** A `worker_threads` Worker or a child process (`spawn`,
  `execFile`, a CLI under test) has its own `fs`; its reads are not guarded.
- **Native readers.** Addons that open files themselves (`better-sqlite3`, DuckDB, `sharp`,
  ONNX runtimes) bypass `node:fs`; so does `fetch` of a `file:` URL.
- **Module loading.** `import` of a file under a root is resolved by Vite, outside the test.
- **Outside a test.** Top-level code in a test file (collection) and `beforeAll`/`afterAll`
  hooks run unguarded, as in Python, where only the test itself is.
- **Concurrent tests.** `test.concurrent` in one file shares one current test, so a hit may be
  charged to its neighbour.

## Opting out

A test tagged `live_data` (Vitest tags: `test(name, { tags: ["live_data"] }, fn)`, or on a
`describe`) and in the slow tier runs unguarded. The slow tier is a file named `*.slow_test.ts`
(tecmo) or `*.slow.test.ts` (vibes-repo, the template), a project named `slow`, or a `slow` tag.
`live_data` outside the slow tier fails the test with a usage error (Python refuses it at
collection). Vitest's `strictTags` needs the tag declared in the config (`tags`, as in the
README). A slow test without the tag is guarded like any other.

## Adopting it

Offenders go in `live_data_baseline`, one test id a line (`#` comments): the file path from the
repo root, then the suites and the test, joined by ` > `, as Vitest prints a failure. Those tests
run unguarded but recorded; at the end of each test file, a baselined test that touched nothing
is printed (`remove from <file>: <id>`) on stderr. New tests are guarded from the first run.

## The process guard

A fast test starts no real process (owner, 2026-12-11; the pytest plugin's docs give the why).
`installProcesses` wraps `node:child_process`'s `spawn`, `spawnSync`, `exec`, `execSync`,
`execFile`, `execFileSync` and `fork` once per worker, then `syncBuiltinESMExports`. While a test
runs, each throws a `ProcessError` naming the test id and the call; a swallowed one fails in
`afterEach`. On unless `process_guard = false` (pyproject table or `provide`) or
`VIBES_TEST_PROCESS_GUARD=0`. Slow-tier tests are exempt; `process_baseline` lists offenders, and
a stale entry is printed. `beforeAll`/`afterAll` run unguarded (as for live data), which is how
this package's own `setup.test.ts` runs its inner Vitest.

## Tests

- `tests/setup.test.ts` runs one inner Vitest session over a small consumer repo wired as a repo
  wires the guard: named and `fs/promises` reads, `node:sqlite`, a link root's target, a
  swallowed error, `live_data` outside slow, the slow opt-out, a slow test without the tag, and
  the baseline report; and the process part: named, default and callback spawners, a swallowed
  error, the slow exemption, the process baseline, and the env switch.
- `tests/processes.test.ts`: the switch and baseline keys, on by default, the guard's states.
- `tests/declaration.test.ts`: the pyproject table, `provide` as the fallback and two homes
  refused, root expansion and link targets, the baseline file, inert with no roots.
- `tests/guard.test.ts`: the prefix match (siblings sharing a prefix do not match), path forms,
  checks only during a test, recording a baselined test, test ids and the slow tier.
