---
title: football-scans adopts the standard (first customer)
status: closed
track: adoption
created: 2026-11-06
updated: 2026-11-06
---

Owner (2026-11-06): "this repo, football-scans, is the first customer." It runs many agents in one
tree on separate tracks, backs up to GitHub, and is about to take on document assembly from
tecmo-super-bowl, so the code-organization standard matters there now.

## Done when

- [x] Skills linked into `.agents/skills`, `.claude/skills` pointing at them.
- [x] `AGENTS.md`: how we work (trunk, push backup, stop-list additions), ownership map.
- [x] One full loop run there, ending with a Haiku commit-everything pass and a push.
- [x] What did not fit is filed here as tickets.

## Log

- 2026-11-06: opened with the standard.
- 2026-11-06: done. Links, AGENTS.md (trunk, push backup, stop-list additions, ownership map),
  first loop run in football-scans (its ticket `261106-repo-vibes-standard`): `yarn check` was red
  on a dead `rg.UPLOAD_PARTS` assignment from another track, fixed and noted; a concurrent agent
  committed its own work mid-session without conflict. `vp fmt` does not follow the skill links.
  Follow-up: [261106-adoption-skill-links-load](../open/261106-adoption-skill-links-load.md).
