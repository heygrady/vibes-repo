# Model names have one home

Track: standards. Opened 2026-12-21, after retiring Gemini Hydrogen took
commits in eight repos (domain review, football-scans session).

`rig_core.reviewers` (what code calls) and `skills/delegate/references/rigs.md` (what agents read)
own the names. Copies that had to be edited by hand:

1. The "Model tiers" line in `AGENTS.md`: here, vibes-package, stock-vibes, hex-world-game, and the
   `agents-doctor` template that spreads it.
2. The "agy subagents" block in football-scans' and tecmo's `AGENTS.md`, and a policy table in each
   `.agents/trust.md`. `trust.md` should hold evidence, not which models are allowed.
3. Relays: football-scans' terra and sol still committed the whole tree after every turn, a month
   after the owner ended that (copied from here 2026-12-21). tecmo's three differ from the
   template. The render command and drift check are in 261220-relay-commit-calls-up.
4. Nothing runs `rig-core reviewers --check`: astra sat one release behind until this review.

## Done when

- [x] The `AGENTS.md` line and the agy block name tiers and point at `rigs.md`; the template too.
- [x] The policy tables in `trust.md` are gone; the evidence rows stay.
- [x] `rig-core reviewers --check` runs in vibes-model's `vibes:upgrade` (the one repo that can fix
      a pin).
- [x] `git grep` for a family name finds `rigs.md`, relays and records only. Relay rendering stays
      in 261220-relay-commit-calls-up.
