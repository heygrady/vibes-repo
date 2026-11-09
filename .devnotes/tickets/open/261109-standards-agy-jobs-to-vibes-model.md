---
title: "Move agy-jobs to vibes-model as a labeller-runtime skill: agy, codex, claude"
status: open
track: standards
created: 2026-11-09
updated: 2026-11-09
---

Recommended, 2026-11-09 (domain-split watch; owner call pending, parked until then): agy-jobs belongs with the code it describes
(label-rig in vibes-model). A skill move, not a repo split; follow
`skills/code-organization/references/domains-to-repos.md`.

Reopen: the owner's call on 261109-standards-domain-split-watch, or a vibes-model session ready to take the skill.

Owner, 2026-11-09: "These are for labeling tasks. Supported labelers: agy, codex, claude. codex
and claude use the SDK but still need policies about how to run them efficiently for isolated
ephemeral tasks so that we're not spilling in unnecessary workspace context or other hidden
footguns. agy requires cli interface to work with account login (we do not support keys). It needs
it's own set of tricks for the same isolation." So the move widens: one skill (or one per
runtime) on running each labeller as an isolated, ephemeral task.

## Done when

- [ ] Pointer ticket in vibes-model with the owner's scope (agy by CLI login, no keys; codex and claude by SDK; isolation for each); its session does the landing.
- [ ] vibes-repo drops it: skills/README.md row, links from other skills, `.agents/skills` link.
- [ ] Customers linking it get a pointer (cross-repo reach rule).

## Log

- 2026-11-09: filed from the owner's call.
- 2026-11-09: owner approved the move and widened it to all three labellers; unparked.
