---
repo: football-scans
skills: [label-rig, label-dataset, model-package]
agent: claude-opus-5-5, subagent of the best-blocks working agent
date: 2026-11-07
status: folded in the same session (vibes-model, label-rig references/task-design.md)
---

The swap judge (football-scans `packages/best-blocks`) spent policy v5 to v8 patching a scheme of
single-choice grades, then redesigned it as sized issues (v9 to v13) once the owner named the
problem.

## Friction

- label-rig steered toward the failure: rounds of 50 on a fresh draw for every change (so each
  patch cost a round, and a moved score could not say whether the scheme or the items moved it);
  the diagnostic fix table sent `overlaps` to "a ruling that picks one"; "one choice field per
  decision" read as one grade per quality; scoring was headline-first, per field only as a
  footnote.
- Silent where the lesson belonged: nothing on describing (a list of issues with a size) against
  grading, on `sure` as the home for doubt, on reading a finding that returns after its ruling as
  structural, on comparing two schemes on the same items, or on checking learnability before
  bulk.

## Done

vibes-model: new `label-rig/references/task-design.md` (glide path, redesign checklist, worked
example); SKILL.md, `calibration.md` (smoke rounds of 10 on the same items), `diagnostic-turn.md`,
`packets-and-schema.md`, `task-card.md`; `label-dataset` (`sure`, contested labels);
`model-package` (is the label learnable); rig-core `calibrate.fields` and `calibrate.kinds`;
ticket `261107-rig-core-learnability` for the sklearn check and a same-items compare command.
Nothing left for vibes-repo; this report is a record and can be deleted once read.
