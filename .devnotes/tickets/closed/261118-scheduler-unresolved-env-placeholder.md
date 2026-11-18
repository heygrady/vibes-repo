---
title: "scheduler: an unresolved required ${VAR} in a job's env reaches the job as literal text"
status: closed
track: tooling
created: 2026-11-18
updated: 2026-11-18
---

Found by football-scans (block-type v33, 2026-11-18): `block-type-full-gbm.json` and
`block-type-lilt-train.json` passed `"LIMIT": "${LIMIT}"` and `"EPOCHS": "${EPOCHS}"` with no
default. Run without `--set LIMIT=...`, `values.subst` keeps the placeholder ("a missing required
placeholder stays"), so the job got the literal string `${LIMIT}` and both Slurm jobs (815, 816)
failed seconds in, after queueing. `transfer.expand_paths` already raises on a leftover
placeholder in a path; env values and arguments do not.

Fix: after substitution, a `${VAR}` with no value and no default left anywhere in the resolved
job (env, args, command) raises before upload, naming the variable and the spec ("no silent
fallbacks": a hard miss raises). Optional values take `${VAR:-}`. Check the callers that rely on
a leftover placeholder being resolved later (if any) before tightening.

football-scans side: the specs now default optional values (`${LIMIT:-}`, `${EPOCHS:-}`,
`${VARIANTS:-}`; commits b760096e and the follow-up).

## Closed 2026-11-18

`values.require_resolved` runs in `Ctx` right after `subst`: any unset required `${VAR}` in any
field of the resolved job raises `ValueError` naming the variable(s), where it sits and the spec,
before upload or submit. `${VAR:-}` and `${VAR:-x}` unchanged. No exempt fields: football-scans'
and tecmo's job specs carry only job values (shell variables live in the staged scripts). Tests in
`tests/test_values.py`; documented in `docs/spec.md`.
