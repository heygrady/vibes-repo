# Tecmo onto PR ceremony: snags (2026-11-08)

- `vibes-flow ceremony` pin step pins one link at a time and runs the install after each. In a
  repo with portal-linked tools, pinning `@heygrady/code-rules` alone fails: the still-portal
  `pkg-doctor` depends on `workspace:*` code-rules ("Workspace not found"). Fix that worked:
  `pkg-doctor pin <each> --no-sync` for all six, then `yarn`.
- Same for Python: `rig-core` depends on `match-core`; pinning rig-core first fails in uv
  ("conflicting URLs for match-core") while match-core is still an editable path. Pin together.
- A fresh pin of `@heygrady/*` is refused as "quarantined" until `.yarnrc.yml` has
  `npmPreapprovedPackages: ["@heygrady/*"]` plus the `npmScopes.heygrady` block; the pin tool
  writes the scope block but not the preapproval, and a repo adopting flow has neither.
- A hot link to another repo's package (tecmo -> football-scans `embeddings`) cannot be pinned until
  that package has a tag; the refusal is correct but the ceremony leaves partial manifest edits
  (pyproject changes) uncommitted in the tree, and a half-written package.json from the first run.
- Adoption checklist is missing: nothing says "add flow, protectedBranches, pre-push, prs, CI, ruleset,
  .yarnrc.yml scope+preapproval" in one place.
