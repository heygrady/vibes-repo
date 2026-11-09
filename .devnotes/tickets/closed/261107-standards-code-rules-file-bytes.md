---
title: "Repo check: what may be committed (file size, data and images in .devnotes, unknown top-level entries)"
status: closed
track: standards
created: 2026-11-07
updated: 2026-11-09
---

**Diagnosis:** missing enforcement of an existing policy, a repo-layer concern, not a code-organization one. Intent kept: stock-vibes' 1 MB staged-file gate (a dataset or binary never lands in git) becomes a check every repo gets, so CI catches what a skipped hook missed.

The policy is already in the toolchain skill (`references/storage.md`: nothing over 1 MB committed, no images or data in `.devnotes/`, no unknown top-level entries there). A bare `file-bytes` constant in code-rules would be a narrow rule (fixtures, wheels and generated assets are false positives, so it needs an exemption list to stay quiet). Better: one repo-layer check that enforces `storage.md` as written, with lockfiles and `.yarn/releases` exempt and a per-repo list, and it folds in the parked [devnotes-layout-check](../parked/261107-standards-devnotes-layout-check.md). Home: repo-doctor ([261108-standards-repo-doctor-split](261108-standards-repo-doctor-split.md)), not code-rules.

## Done when

- [x] The check reports tracked files over the limit (default 1 MB, configurable) and data or images under `.devnotes/`, per `storage.md`; lockfiles and `.yarn/releases` exempt by default; tests cover limit, exemption and a git-ignored file.
- [x] The parked devnotes-layout-check is closed as folded in.
- [x] The toolchain skill's storage reference and the AGENTS.md policy name it; stock-vibes drops its shell gate (a pointer in its adoption ticket, not work in its tree).

## Log

- 2026-11-07: filed from the stock-vibes adoption.
- 2026-11-09: reworked per the rubric review: reframed as the repo layer's enforcement of storage.md (size, devnotes contents, top-level entries), homed in repo-doctor; the parked devnotes-layout-check folds in.
- 2026-11-09: built in repo-doctor `src/rules/committed.ts`, run by `checkRepo` over `git ls-files` only: `commit-size` (error) a tracked file over 1 MiB not exempt (lockfiles anywhere, `.yarn/releases` by default; `vibes.json` `committed.maxMB` and `committed.exempt` globs, a new schema key in vibes-config; the Python twin reads vibes.json as a dict and validates nothing, so it needed no change); `devnotes-content` (error) an image or PDF by extension, or any binary by git's NUL-byte test, under `.devnotes/`; `devnotes-layout` (warning) a top-level `.devnotes/` entry outside the layout. Severities: a big file is permanent in history and the repo has an explicit way to allow one, binaries in .devnotes have no exception, an off-layout entry is drift moved by a repo job (repo-doctor `docs/check.md`). Tests `tests/rules/committed.test.ts`. Skill: toolchain `references/storage.md` (and `SKILL.md`, `references/vibes-config.md`) name the check; vibes-repo's AGENTS.md has no storage policy line, so the toolchain skill is where it is named. Findings: vibes-repo clean; football-scans `commit-size` on `.devnotes/projects/05-quality-report/data/page-metrics.jsonl` (1.1 MB) and `devnotes-layout` on `grady/`, `scratch.md`, `tecmo-resources.md`; stock-vibes (both checkouts) clean; tecmo (extra) three `commit-size`. Not noisy, threshold kept. stock-vibes pointer: a line on its `261109-repo-add-repo-doctor` ticket to drop the `big-files` gate in `vibes-hooks.json` once repo-doctor runs in its check. Parked 261107-standards-devnotes-layout-check closed as folded in.
- 2026-11-09: Closed (completed).
