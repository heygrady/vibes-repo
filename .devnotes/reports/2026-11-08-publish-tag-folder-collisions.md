# publish version step: <folder>@<version> tags collide across apps/packages/tools

Tecmo ceremony with flow 0.1.6 (pin and gate now pass). The version step versioned workspaces in
order, one commit and tag each, and died at the first duplicate tag: `scouting-block-flow` is both
`apps/scouting-block-flow` and `packages/scouting-block-flow`. Tecmo has ten more folder names
that exist under two of apps/, packages/, tools/ (balance-simulation, edition, historical-editions,
player-data, ratings, rom-extract, roster-selection, roster-sources, team-season-profiles,
unified-player-data).
Problems: (1) `vibes-publish status`/`version` should refuse up front, before writing any commit,
when two planned workspaces map to one tag (the plan is all-or-nothing in spirit, but the
loop commits as it goes, leaving a half-versioned branch that a rerun cannot resume: the next run
re-plans the colliding sibling and `refuseUnsafe` throws on the existing tag). (2) `pkg-doctor`
has no rule for folder names unique across apps/packages/tools, though the tag scheme needs it.
(3) The flow ceremony resume does not recover from a partial version step.
I renamed apps/scouting-block-flow to apps/scouting-block-flow-app and re-tagged by hand.
