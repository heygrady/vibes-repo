---
title: Python version policy for vibes repos (most pin 3.12, now security-only)
status: open
track: standards
created: 2026-12-04
updated: 2026-12-04
---

heygrady, 2026-12-04, pasted python.org's release status: 3.15 bugfix (released 2026-10-09),
3.14 bugfix, 3.13 and 3.12 security only (3.12 ends 2028-10), 3.10 end of life.

Today: vibes-repo, vibes-model, vibes-package, data-labelling-skill, football-scans and tecmo pin
3.12 (`.python-version`), and vibes-repo's root and its scaffolds declare `>=3.12,<3.14`; only
stock-vibes runs 3.14. The `<3.14` ceiling blocked stock-vibes from installing `vibes-store`
(fixed for that package: shared libraries declare `>=3.12` with no ceiling, PR #142).

## Done when

- [ ] A written policy (toolchain skill): which Python new repos start on, how far behind the
      newest bugfix release a repo may sit, and that shared libraries carry no upper bound.
- [ ] The scaffolds (`pkg-doctor new py*`, repo-create) stop writing `<3.14`.
- [ ] A move plan per repo (3.12 to a bugfix release), with the dependency age gate and the 5090
      worker images in mind.

## Log

- 2026-12-04: filed from the release table; found while adopting vibes-store in stock-vibes.
