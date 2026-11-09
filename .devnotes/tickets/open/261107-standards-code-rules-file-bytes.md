---
title: "Repo check: what may be committed (file size, data and images in .devnotes, unknown top-level entries)"
status: open
track: standards
created: 2026-11-07
updated: 2026-11-09
---

**Diagnosis:** missing enforcement of an existing policy, a repo-layer concern, not a code-organization one. Intent kept: stock-vibes' 1 MB staged-file gate (a dataset or binary never lands in git) becomes a check every repo gets, so CI catches what a skipped hook missed.

The policy is already in the toolchain skill (`references/storage.md`: nothing over 1 MB committed, no images or data in `.devnotes/`, no unknown top-level entries there). A bare `file-bytes` constant in code-rules would be a narrow rule (fixtures, wheels and generated assets are false positives, so it needs an exemption list to stay quiet). Better: one repo-layer check that enforces `storage.md` as written, with lockfiles and `.yarn/releases` exempt and a per-repo list, and it folds in the parked [devnotes-layout-check](../parked/261107-standards-devnotes-layout-check.md). Home: repo-doctor ([261108-standards-repo-doctor-split](261108-standards-repo-doctor-split.md)), not code-rules.

## Done when

- [ ] The check reports tracked files over the limit (default 1 MB, configurable) and data or images under `.devnotes/`, per `storage.md`; lockfiles and `.yarn/releases` exempt by default; tests cover limit, exemption and a git-ignored file.
- [ ] The parked devnotes-layout-check is closed as folded in.
- [ ] The toolchain skill's storage reference and the AGENTS.md policy name it; stock-vibes drops its shell gate (a pointer in its adoption ticket, not work in its tree).

## Log

- 2026-11-07: filed from the stock-vibes adoption.
- 2026-11-09: reworked per the rubric review: reframed as the repo layer's enforcement of storage.md (size, devnotes contents, top-level entries), homed in repo-doctor; the parked devnotes-layout-check folds in.
