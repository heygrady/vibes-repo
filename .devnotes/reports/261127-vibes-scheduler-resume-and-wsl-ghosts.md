# Diagnostic: `vibes-scheduler` `--resume` for self-checkpointing jobs & WSL-reboot ghost Slurm jobs

- **Date:** 2026-11-27
- **Repo:** `tecmo-super-bowl` (Stage D 303-source pipeline on `5090-dreams`)
- **Tool:** `vibes-scheduler`

## 1. `--resume` refuses self-checkpointing jobs without `page_marker`
- **What happened:** `linker-stage-d-all303` (Slurm `1734`) hit its 10h wall-clock limit (`exit 124`) after writing ~210 / 303 atomic per-source shards into `out/fill/links/`.
- **Friction:**
  - `vibes-scheduler run ... --resume` failed with: `does not checkpoint (no page_marker): --resume would redo it all; --rerun`.
  - `vibes-scheduler run ... --rerun` calls `set_aside()`, which moves `out/` to `out.before-<stamp>` — which would have hidden all 10 hours of finished shards!
  - Workaround required manually SSHing in to `rm -f /home/heygrady/gpu-jobs/runs/linker-stage-d-all303/DONE` and then calling `vibes-scheduler run` without `--rerun` or `--resume`.
- **Suggested fix:** Support a job-spec declaration (e.g., `"self_resumes": true` or allowing `--resume` when `checkpoint` is declared even without `page_marker`) that clears `DONE` without moving `outputs_dir` aside.

## 2. WSL reboot leaves ghost `RUNNING` Slurm jobs at 0% GPU
- **What happened:** On 2026-11-26 at 11:56 AM, `5090-dreams` restarted WSL (`dmesg` showed fresh hypervisor/WSL boot). `vibes-scheduler status` continued reporting Slurm `1731` (`mentions-fill-stage-d-all303`) as `RUNNING` for 50+ minutes even though GPU utilization was `0%`, VRAM was `83 MiB`, RAM was `0 GiB`, and `pgrep -af python` showed no job process running.
- **Suggested fix:** In `vibes-scheduler status` (or `follow`), flag a `RUNNING` Slurm job whose `slurm_job` has 0 matching user processes / 0% GPU after a recent boot (`uptime` < job start time) as a stale/ghost job so operators or agents immediately see it needs `stop` + resume.
