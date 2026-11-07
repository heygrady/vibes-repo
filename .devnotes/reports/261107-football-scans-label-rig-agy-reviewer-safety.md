---
repo: football-scans
skills: [label-rig, agy-jobs]
agent: claude-opus-5-5 (default), working agent
date: 2026-11-07
---

A reviewer bakeoff for the swap judge (terra, luna, gemini through agy) on calibration rounds of 50.

## Friction

- label-rig says to smoke-test the schema on every provider with one item, but nothing said to
  look at **how** the provider did the call. agy in print mode is a coding agent: a ten-picture
  batch took 21 model calls and 3 to 4 minutes, running Python, `pytesseract` and `git status`
  in its sandbox and writing to `/tmp`, because it inherited the owner's interactive settings
  (`toolPermission: proceed-in-sandbox`, `allowNonWorkspaceAccess: true`). The answers scored
  well, so nothing looked wrong until the timings did.
- Two full rounds then ran in parallel on that setup, and a fix was tested with a full round of
  five batches when one batch showed it. Nothing in the skills said one stream per quota account
  or "test a fix with one batch".
- agy's diagnostic turn (`--conversation`) silently returned turn 1's `structured_output` when
  the model answered in prose: 3 of 5 diagnostics lost before anyone noticed.

## Suggested polish

- Done in this session: the new optional `agy-jobs` skill (safe execution space for agy and
  codex, per-call deny settings, the tool audit, pictures, stale follow-up output, quota and one
  stream, budget and red flags, smoke first); a pointer to it in label-rig section 4; rig-core's
  `Agy` now audits every call's tool steps from stream-json and fails a call that does anything
  but read its packet.
- label-rig's calibration section could add one line: "a reviewer's speed and usage per batch are
  part of the smoke; a batch far slower or larger than its peers is a setup bug until shown
  otherwise".
- The diagnostic turn now asks whether the reviewer could answer honestly (forced answers,
  collisions, hidden and shadow domains), on the owner's word; a gate round only counts when it
  says yes or mostly.
