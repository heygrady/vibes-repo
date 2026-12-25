# A burn-in that its own bound ends is judged a crash

Track: scheduler. Filed 2026-12-25 by football-scans (media guides), from `region-lean-train`.

The docs say a burn-in's time box ending it is a clean finish. Two cases still fail the trust ladder:

- **The bound ends it (exit 137).** The driver says "burn-in time box reached: a clean finish" and the run ends 0, but
  the job doctor reads the last sample's `exit_code: 137` as `crash_under_load`, red: `trust: burnin failed, exit 1 (job
  doctor: red)` (Slurm 3372).
- **The job's own soft budget ends it (exit 75).** `FAILED: … exited with code 75`, and the burn-in stays
  "running/unpulled" in `trust` (Slurm 3380). A job with `MINUTES` in its burn-in can never pass.

Worked around by giving the burn-in a small whole run (fewer seeds, epochs or sources) and its own `max_hours`, which
also proves the last steps. That may be the better advice for the docs in any case.

## Done when

- [ ] The doctor knows the time box ended the run, and does not call it a crash.
- [ ] A burn-in's exit 75 counts as clean, or `spec.md` says to use a small whole run.
