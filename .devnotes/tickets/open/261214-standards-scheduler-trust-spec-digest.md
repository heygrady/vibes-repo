---
title: "Scheduler trust ladder: spec-text edits reset trust, and server-shaped jobs have no path up the ladder"
status: open
track: standards
created: 2026-12-14
updated: 2026-12-14
---

Follow-up to W3 (the trust ladder) of [261211-standards-scheduler-job-health](261211-standards-scheduler-job-health.md).
Code: `packages/scheduler/src` `trust.py`; spec: `packages/scheduler/docs/spec.md`.

## Why

Evidence from tecmo-super-bowl. Owner, 2026-12-14: "We keep running into trust issues. Are these
legit ... or noisy?" Tecmo has its own ticket for fixing its qwen-serve job; this one is the
scheduler's side.

1. **Spec-text edits reset trust.** The trust key is sha256(spec file bytes + `code_version`, else
   + setup/run scripts)[:16]. 0.11.2 (`fcee552b`) made script-only edits of a proven spec inherit
   trust, but any byte change in the spec file still starts over, including descriptive fields that
   cannot move what runs on the host: `about`, `authorization`, `checkpoint` text,
   `plan.memory_driver` prose. In tecmo, a one-character whitespace edit to qwen-serve.json's
   `checkpoint` string alone would have reset its trust.
2. **Server-shaped jobs have no path up the ladder.** Tecmo's qwen-serve holds llama-server for a
   session and ends by `vibes-scheduler stop`. The scheduler requires `modes.smoke`, and smoke and
   burn-in count green only on exit 0, so every server job must hand-write a probe-and-exit smoke
   script. Its full runs end by stop, so they never record a verdict and can never reach `trusted`.
   In practice such specs live on `--skip-ladder` (qwen-serve: two keys, both skip-ladder only).

Owner (2026-12-14), on the raw-bytes spec digest: "That seems like a mistake. That's going to
invalidate the ladder constantly."

## Plan

**Decided: the raw-bytes spec digest is a bug to fix, not a design to keep.** Option 1: hash a
canonical form of only the fields that can change what runs on the host (drop a declared set of
descriptive fields: `about`, `authorization`, `checkpoint`, `plan` prose; canonicalize the JSON
before hashing), or treat spec edits that touch only those fields like script edits (inherit
trust). Either way a text-only edit keeps the key.

**Open, owner picks (server jobs):**

2. A server job kind, e.g. spec `serve: {health_url, probe}`. Smoke = start, wait for health, run
   the probe command, stop, exit 0. Burn-in = serve for the box, `stop` counts as clean. A full run
   ended by `stop` after a healthy period counts green.
3. Leave as is and document the pattern (probe-and-exit smoke mode, burn-in timebox) in
   `docs/spec.md` with a server example.

## Done when

- [x] Spec digest fixed (option 1) with tests: a descriptive-only edit (`about`, `authorization`,
  `checkpoint`, plan prose, whitespace) keeps the trust key; an edit to a field that changes what
  runs still resets it; the declared field set is in `docs/spec.md`.
- [x] Owner has chosen option 2 or 3 for server jobs (option 2).
- [ ] The chosen change lands with tests and a release.
- [ ] Tecmo's qwen-serve goes smoke -> burn-in -> full without a skip, and an `about` edit does not
  reset it.

## Log

- 2026-12-14: filed from tecmo's trust question (lead). Owner decided the spec-digest fix; Owner to
  decide: server job kind (option 2) or document the pattern (option 3).
- 2026-12-14 (tecmo lead, 20:55): more evidence, then **option 1 built** on
  `fix/scheduler-trust-spec-digest`. Tecmo's palette-bulk lost its trust tonight because a
  `code_version` line was added to its spec; the same scheduler pull credited the 11th's smoke
  run to the new key, so the "re-proof" was a 10-minute burn-in of nothing new. Owner, on it:
  "This is silly, right? Aren't these trust keys super fragile and creating a lot of rework
  ceremonies to reprove nothing at all?" then "yes, file the report and fix it". Built: the key
  and `spec_digest` hash the spec's canonical JSON without `DESCRIPTIVE` fields (`about`,
  `authorization`, `checkpoint`, `ladder_reason`, `telemetry_reason`, `outputs_elsewhere`, top
  level and per mode; `plan.memory_driver`); a key with no record carries over the record of the
  same spec's raw-bytes key (`carry_legacy`, at `run` and `trust`), so the switch re-proves
  nothing. Two tests; 132 scheduler tests pass; `docs/spec.md` updated. Server jobs (option 2 or
  3) still open for the owner.
- 2026-12-14 (tecmo lead, 21:40): owner: "go with option 2, build the server job kind". Built on
  `feat/scheduler-server-jobs`: spec `serve: {health_url, probe, ready_minutes?}`; `serve.py`
  stages the run script as `server.sh` under a wrapper `run.sh` (health check with curl, then
  smoke = probe and stop, burnin/full = serve until `SERVE_STOP` or the bound, both clean); `stop`
  on a running server writes `SERVE_STOP`, waits for DONE and pulls, so full runs reach the
  ladder; smoke needs no `modes.smoke`. Tests assert the wrapper's text per mode, the field
  rules, staging and the clean stop with a fake host: no process runs (owner: "Mocks are your
  friend. You NEVER EVER NEVER EVER need to hit real resources in tests"; a first draft ran the
  wrapper in bash under the slow tier, deleted). `docs/spec.md` "Server jobs on the ladder".
  Left: tecmo's qwen-serve adopts `serve` and climbs the ladder.
- 2026-12-18: football-scans: the trust key includes `name`, so a driver that put a per-run label in the name made every run a new untrusted key (three refusals). Warn at `run` when `name` uses a `--set` variable whose value changes run to run (or document: name = stable identity, labels go elsewhere).
- 2026-12-21: trust should follow the resolved settings. A serve job proven with `--set PARALLEL=16`
  had to be proven again when 16 became the spec's default, though the job that ran was identical.
