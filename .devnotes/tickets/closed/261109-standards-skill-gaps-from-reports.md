---
title: "Skill gaps named by customer reports: corepack, cross-repo pins, adoption checklist, three one-liners"
status: closed
track: standards
created: 2026-11-09
updated: 2026-11-09
---

From the diagnostic reports triaged 2026-11-09 (deleted; these lines carry them). Read the named skill end to end before changing it; each is a line or a short paragraph, so fold them in one pass and note the behavior change in the log.

- **toolchain CI template, corepack** (tecmo PR #1): the template says "No Corepack" because the repo commits `yarnPath`. A repo with `packageManager: yarn@4` and no committed `yarnPath` dies in `setup-node` with `cache: yarn` on the runner's global Yarn 1.22. Say when `corepack enable` is needed (`references/commands.md`, around line 269).
- **cross-repo, pinning** (hot-PR first use, tecmo PR ceremony, stock-vibes realign): a consumer needs `npmScopes` and `npmPreapprovedPackages: ["@heygrady/*"]` in `.yarnrc.yml` before `pin` can install (the age gate quarantines fresh versions); a pinned Python package's `workspace = true` sibling (rig-core to match-core) is not resolvable by a consumer, so it pins both together (`pin --no-sync` for each, then one install); caret pins on 0.x never reach new minors.
- **adopting.md checklist**: nothing lists, in one place, what a repo adopting flow needs: `vibes-flow`, `protectedBranches`, pre-push guard, prs, CI, ruleset, `.yarnrc.yml` scope and preapproval, and `docs/storage.md` (`pkg-doctor storage` errors without it). Also: the stock-vibes Customers row still says it merges when the tools are published (they are; it waits on the owner's word and the ruleset), and a repo with collaborators cannot link vibes-package's skills while vibes-package has no remote.
- **gh-repo**: private cross-repo CI for uv git sources needs a git `insteadOf` rewrite with a fine-grained token (two secrets; vibes-model `docs/ci.md`); add it as a pattern.
- **code-organization**: a name that is both a module and a function (`place`) cannot go on a package surface without shadowing the module; give the row-level wrapper its own name (`place_in_row`). One line.
- **cli-feature**: Python CLIs use cyclopts, but a stdlib-only library (match-core) runs its codemod on argparse (`python -m`, exit codes 0 and 2, `--json`). Say whether that is an allowed exception.
- **For vibes-model** (owner of `label-dataset`, `model-package`, `label-rig`): from football-scans' region assessment, model-package's eval and compare steps (and work-loop step 2 for "score", "compare", "held-out") should send the agent first to label-dataset's "grep the reader for a filter on who labelled" check; label-policy.md needs a line on ranking answers under different guide lineages (policy version before time); the port runbook needs a "no weights saved: the port is a retrain" case. From the agy reviewer bakeoff: a label-rig calibration line, "a reviewer's speed and usage per batch are part of the smoke; a batch far slower or larger than its peers is a setup bug until shown otherwise". Hand these to vibes-model's session (cross-repo skill, Messages).

## Done when

- [x] Skill bullets folded (toolchain, cross-repo, gh-repo, code-organization, cli-feature), 2026-11-09.
- [x] The adopting.md checklist and the two Customers-row fixes (`docs/`, outside the skills; do in a docs pass).
- [x] The vibes-model bullet is filed in vibes-model.

## Log

- 2026-11-09: filed in the reports triage.
- 2026-11-09: folded into skills: toolchain `references/commands.md` (corepack when no `yarnPath`), cross-repo (Pinning traps: preapproval, sibling pins together, 0.x carets), gh-repo (uv git source `insteadOf`, name every host repo), cli-feature (stdlib-only exception, argparse), code-organization (module/function name shadowing on the surface). vibes-model bullet filed as vibes-model `261109-skills-guidance-from-football-scans-reports`. Left: the adopting.md checklist and Customers rows (docs/, not edited in this pass). Note: code-organization SKILL.md is 205 lines, over the 200 budget before this pass; it needs a split-file trim.
- 2026-11-09 (later): adopting.md checklist and Customers rows done; skills reread end to end; code-organization trimmed to 194 lines (hidden and shadow domains moved to references/). All boxes ticked; closes at the commit pass.
- 2026-11-09: all done-when boxes ticked. Closed; board row removed.
