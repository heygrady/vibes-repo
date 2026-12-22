# vibes-scheduler: a burn-in's own time box is judged a crash

- **From:** football-scans, `tools/rented-gpu/jobs/r6-base-1-ingest.json`, Slurm 2913, 2026-12-22.
- **What happened:** the burn-in ran to its default 10-minute box. The script did not exit on the
  first signal, so it was killed at the end of the 5-minute grace (exit 137). `run.log` ends
  "burn-in time box reached (exit 137): a clean finish" and `DONE` is 0, but the pull judged the run
  red, `crash_under_load`, and the full run was refused.
- **Likely cause:** the driver knows about the box; the judge reads only the telemetry's last
  `exit_code: 137`.
- **Suggested:** the driver records the time box as the reason, and the judge reads it.
- **What we did:** gave the burn-in `max_hours: 2` so it finishes on its own. No `--skip-ladder`.
- **Smaller:** `host.mem_gb` takes only whole numbers; 2.7 passes `doctor` and then `sbatch` fails
  with an empty message. `doctor` could say so.
