---
title: "Layer model: repo/workspace, package, package brand; assess where each skill, rule and tool belongs"
status: open
track: standards
created: 2026-11-09
updated: 2026-11-09
---

Owner, 2026-11-09, on the pkg-doctor conflict (261108-standards-package-policy-handover): "We
should asses this carefully and consider that no firm decision has been made." The conflict
signals one of: a mixed domain to demux, a subdomain owned by its parent, or a bad split to
re-absorb. The vision:

- **repo / workspace**: what a workspace is; the package<->workspace contract ("repo understands
  apps live in workspaces and a broad type of package; workspace policy says it lives in the
  `apps` workspace").
- **package**: package skills and ceremonies, and the brand<->package contract ("package policy
  says it's exposing package.json and readme and docs and tests"); package release ceremony,
  package shapes, package doctor.
- **package brands**: e.g. model package (vibes-model), a future astro app ("vibes-astro-app or
  something similar": "how we adapt a best practices astro app with our other policies").

Each layer defines the contract with the layer below it and owns its own insides; "there are
always integration points".

## Done when

- [ ] Assessment (no moves): every skill, pkg-doctor rule and command, code-rules rule, flow and
      publish step sorted into repo/workspace, package or brand; each mixed one named with its
      demux; each integration point named with its owner (the layer that defines the slot).
- [ ] The extension point for brands: how a brand repo supplies its kinds, templates, rules and
      ceremony steps to the package and repo tools (py-model-package is the first case).
- [ ] Owner reads it and decides; 261108-standards-package-policy-handover and
      261108-standards-repo-doctor-split are revised to match.

## Log

- 2026-11-09: filed from the owner's note; the handover's pkg-doctor half is on hold meanwhile.
