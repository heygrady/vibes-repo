# Slow-test warning: false alarms from one contended run (stock-vibes, 2026-12-08)

Skill/tool: `@heygrady/flow` commit plan, `features/commit/slow.ts` (pytest `--durations`).

A `vibes-flow commit` plan in stock-vibes warned "70 test(s) over a second". The same tests, timed
alone minutes later: slowest 0.57 s serial (`-n 0`), 1.32 s under xdist; nothing else near a
second. The recorded list (`.git/vibes-hooks/slow-tests.json`) had
`replay/tests/test_features.py::test_every_registered_view_reads_only_what_was_known_at_t` at
26.5 s (0.57 s alone), 52 of 70 in market-store's file-IO tests. The machine was busy for that
window (a bulk data pull rewriting cache year files; maybe another session's disk work), and one
run's per-test wall time under `--numprocesses=auto` reported it as slow tests.

The operator read the warning as a test-quality problem ("Are we doing something silly like making
network requests in tests?"): the warning sent the session hunting a problem the tests did not have.

Suggested fix: before warning, re-run only the flagged tests serially (`-n 0`, `--durations`) and
warn only on those still at or over `SLOW_MS`; or report a test only when it is slow on two runs.
Recording `os.getloadavg()` beside the list would also show a contended run.
