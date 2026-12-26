---
title: "scheduler: one way to get private packages onto a host (locked wheels built on the Mac, uploaded with the job)"
status: closed
track: standards
from: owner (2026-12-18, football-scans storage overhaul domain review)
labels: [scheduler, packaging, environments]
created: 2026-12-18
updated: 2026-12-26
links:
  - ../open/261218-scheduler-env-cache.md
---

## Why

Hosts have no GitHub credential (by design). Three ways get private vibes packages there today:
`environment.private_git` (ssh -A into a setup Slurm job; refused for containers and recipes),
container images, and football-scans' `embed_inputs.ship_libs` (copies the installed
`vibes_store` into the job's inputs, 2026-12-18). Each repo will invent a fourth.

## Do

The scheduler builds wheels for the job's declared private packages from the Mac's lock
(`uv build` / `uv export`), uploads them with the job, and points setup at them
(`UV_FIND_LINKS`). Keyed into the env recipe, so a version bump rebuilds the environment. Then
football-scans drops `ship_libs`.

## Log

- 2026-12-18: filed from the football-scans domain review (domain 5).
- 2026-12-18 15:30: built on feat/private-packages. `environment.packages: [names]` (with or
  without a recipe): `run` builds each named package and its private lock dependencies at the
  locked commit on the Mac (`git fetch --depth 1 <remote> <commit>`, `uv build --wheel <subdir>`,
  cached in `<state>/wheels/<name>-<commit12>/`), uploads them to `<run>/wheels/` with
  `requirements-private.txt`, exports `UV_FIND_LINKS` and `UV_CONSTRAINT` in job.env; wheel names
  and commits join the recipe digest, the pin file the no-recipe `SETUP_KEY`. Proved on the
  football-scans lock: vibes-scheduler 0.23.2 + vibes-store 0.10.0 built in 2 s and installed into
  a clean venv from the shipped folder. `private_git` deprecated in the docs (still works). Also
  `fix(store)`: `python -m vibes_store.homes` no longer warns. Next: football-scans drops
  `ship_libs` (its ticket 261217-drive-home-for-products).
- 2026-12-26: closed, completed. Released (`4a88fa2`, `9de3989` in the scheduler CHANGELOG); football-scans dropped `ship_libs` 2026-12-18.
