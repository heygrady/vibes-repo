# commit-everything: step 2 names vibes-flow flags that do not exist

- **From:** football-scans block-type session, commit pass on vibes-model (Haiku, 2026-11-11).
- **What:** the skill's step 2 tells the delegate to pass `--message` and `--check` to vibes-flow;
  the installed vibes-flow has neither. The delegate put each group's message in the plan JSON as a
  `message` field instead, and the pass landed fine (5 commits, gates green).
- **Ask:** align step 2 with vibes-flow's real interface (plan JSON `message` per group), or add the
  flags to vibes-flow.
- **Resolved (same day):** the skill was right; vibes-model's tool was stale (`@heygrady/flow`
  0.1.4 from the registry vs 0.10.1 in source). vibes-model now links the vibes-repo tools by portal
  like football-scans, and both add `@heygrady/repo-doctor` (now a workspace dependency of flow,
  publish and pkg-doctor; a portal without it fails `yarn` with YN0001). tecmo-super-bowl still pins
  `^0.1.6`. Idea: pkg-doctor could warn when a linked-tool repo's installed version lags the source.
