---
title: "scheduler: one way to get private packages onto a host (locked wheels built on the Mac, uploaded with the job)"
status: open
track: standards
from: owner (2026-12-18, football-scans storage overhaul domain review)
labels: [scheduler, packaging, environments]
created: 2026-12-18
updated: 2026-12-18
links:
  - 261218-scheduler-env-cache.md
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
