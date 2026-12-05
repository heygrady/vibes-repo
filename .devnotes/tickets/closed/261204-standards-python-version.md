---
title: Python version policy for vibes repos (most pin 3.12, now security-only)
status: closed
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

## Decision

heygrady, 2026-12-04, approving the driver's recommendation:

> "New repos start on 3.15."
>
> "Existing repos on 3.12 move up, since 3.12 now gets security fixes only. Go to 3.15 where tests
> pass; 3.14 is a fine stop if something lags."
>
> "Published packages: requires-python = ">=3.13", no ceiling."

The floor follows SPEC 0 (3 years; 3.12's window closed October 2026). Written in the `toolchain`
skill (Python: uv, ruff, ty, pytest).

## Done when

- [x] A written policy (toolchain skill): which Python new repos start on, how far behind the
      newest bugfix release a repo may sit, and that shared libraries carry no upper bound.
- [x] The scaffolds (`pkg-doctor new py*`, repo-create) stop writing `<3.14`.
- [x] A move plan per repo (3.12 to a bugfix release), with the dependency age gate and the 5090
      worker images in mind.

## Log

- 2026-12-04: filed from the release table; found while adopting vibes-store in stock-vibes.
- 2026-12-04: vibes-repo moved: `.python-version` 3.15; root, scheduler, vibes-config-py and store
  `requires-python = ">=3.13"` (no caps); ruff `py313`, ty 3.13; pkg-doctor's fallback and test
  fixtures `>=3.13`; `python-requires` now also warns on an upper cap. `uv sync`, `yarn check`,
  `yarn test` pass on 3.15.2 (CI reads `.python-version` through uv; no workflow edit). Scaffolds
  copy the root's value, so they write `>=3.13`; `repo-doctor new-repo` copies the template, so
  new repos get whatever vibes-repo-example holds (below).
- Still to do, one per repo (current pin, requires-python): vibes-repo-example 3.12, `>=3.12,<3.14`
  in root, example-py, example-cli-py, example-api (a template repo: set `.python-version` 3.15,
  root and example-py `>=3.13`, drop caps, ruff/ty targets, re-sync its lock); data-labelling-skill
  3.12 `<3.14`; vibes-model 3.12 `<3.14`; vibes-package 3.12 `<3.14`; football-scans 3.12 `<3.14`;
  sklearn-emeans 3.12 `<3.14`; webgpu-torch-experiment 3.12 `<3.13`; rom-fun 3.12 `>=3.12`;
  tecmo-super-bowl 3.12 (no requires-python); zelda-characters 3.14 (none); stock-vibes 3.14
  `>=3.14` (to 3.15, floor `>=3.13` for its published packages). Torch repos (vibes-model, the 5090
  worker images) check the cp315 wheels and the age gate first.
