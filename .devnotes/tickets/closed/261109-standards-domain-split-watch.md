---
title: "Domain-split watch: when a vibes-repo domain gets its own repo, and today's candidates"
status: closed
track: standards
created: 2026-11-09
updated: 2026-11-09
---

Owner, 2026-11-09: "We should be on the lookout for when those kinds of domains deserve to be
split out because they have their own universe of sub-domains or a sufficient quantity of tooling
that customers need that are not necessarily suited for the core vibes-repo workspace or, like
vibes-package, cover such a foundational concept that needs it's own space to capture the types
of nuances it covers." Precedents: vibes-model, vibes-package. Principle in `docs/principles.md`
(Domains grow into repos).

## Done when

- [x] The split signals live in one skill (code-organization's "when to start a package" grown
      one step, or repo-create; pick one home), with how the split runs (repo-create, cross-repo
      pin, the handover ticket pattern of 261108-standards-package-policy-handover).
- [x] A short assessment of today's candidates for the owner, each with the signals it shows and
      a recommendation (split now, watch, keep): e.g. storage (disk-upkeep, local-upkeep,
      archive-upkeep, the asset record, pkg-doctor storage, the vibes-scheduler plan); the
      ceremony tools (flow, git-hooks, publish).
- [ ] The owner's call on each recorded; a split gets its own ticket.

## Assessment (2026-11-09, for the owner)

Signals as written in `skills/code-organization/references/domains-to-repos.md`: its own
universe, tooling customers take apart from the core, a foundational concept, its own cadence,
its own machinery; against: the core depends on it, it is one small package, it is still finding
its shape.

| Candidate | Signals it shows | Against | Recommendation |
| --- | --- | --- | --- |
| **Storage and jobs**: `disk-upkeep`, `local-upkeep`, `archive-upkeep`, the asset record, `pkg-doctor storage` (about 360 lines), `vibes.json` `environments`/`admission`, the vibes-scheduler plan (project 05) | Its own universe (three skills and a reference that mostly cite each other); its own machinery (archive drives, the 5090, HF, RunPod); only the data repos need it (football-scans, tecmo), not blog, neat-js or stock-vibes; its own cadence (scheduler phase 1 runs in football-scans) | Still finding its shape: the policy is from 2026-11-08 and the scheduler's seven decisions are provisional; the code is small; `environments` lives in vibes-config, which every tool reads | **Watch.** Tips when the scheduler's phase 2 package ticket is filed: start that package, `pkg-doctor storage` and the three skills in their own repo (a `vibes-data` or `vibes-jobs`), not here. Until then, nothing moves. |
| **Ceremony tools**: `flow` (about 2,050 lines), `git-hooks` (650), `publish` (1,330) | Foundational; every customer links them | They are vibes-repo's purpose (principles: "central tools that run the ceremonies"); tight edges (flow on pkg-doctor, git-hooks on publish); the work-loop and publish skills are written around them | **Keep.** |
| **Agent runtimes**: the `agy-jobs` skill | Its implementation is all in vibes-model rig-core (`providers.py`, the quota floor); its users are label rigs and reviewers there | One optional skill, no code here | **Move the skill to vibes-model** (beside `label-rig`), with a catalog line here; a skill move, not a repo split. |
| **Cross-repo links**: `pkg-doctor link/pin/links` (about 1,060 lines), the `cross-repo` skill, `toolchain/references/sharing.md` | Customers use it apart from package policy | It is the repo domain the repo-doctor split already keeps here; small next to the rest | **Keep**; in `261108-standards-repo-doctor-split`, put `links` with `repo-doctor`, not with the package tools leaving for vibes-package. |
| **Repo tooling**: `new-repo`, `gh` (the approved repo-doctor workspace) | — | Approved as a workspace here (2026-11-08) | **Keep** (already decided). |

## Log

- 2026-11-09: filed from the owner's note.
- 2026-11-09: the signals and the split procedure written once, as code-organization
  `references/domains-to-repos.md` (linked from the skill and from `repo-create`); the assessment
  above is for the owner. Owner to decide: storage (watch, tip at the scheduler's phase 2),
  ceremony tools (keep), `agy-jobs` (move to vibes-model), links (keep, with repo-doctor).
- 2026-11-09: recorded too early as approved; the owner is still reading the recommendations ("I don't understand this yet. I'll read up"). Pending. 261109-standards-agy-jobs-to-vibes-model is parked on this call.
- 2026-11-09, owner on the calls:
  - Storage and jobs: "This is a new repo? Maybe. What is it called? Is storage and jobs one thing or still a mixed domain?" Open; answered in chat (two domains, see below), still watch.
  - Ceremony tools: "seems core but probably each split repo has intrinsic ceremonies. So, ceremony generally versus the package release ceremony or the model promotion ceremony are specific to those domains." Kept: core owns ceremony in general (flow: branch, commit, PR, release steps); each domain repo owns its intrinsic ceremony (model promotion in vibes-model) and plugs into flow.
  - agy-jobs: "Sure. I guess so. Yes. These are for labeling tasks." Moves to vibes-model, scope widened (261109-standards-agy-jobs-to-vibes-model).
  - Cross-repo links and pkg-doctor: "it's known that pkg doctor kind of blurs with what is repo and what is package. We will need to continue to monitor this for where the natural divide is. It's just as reasonable for the pkg tools to remain core to the repo because our repo is defined necessarily as a yarn+uv hybrid workspace ... Repo defines the workspace management contract and the core thing a workspace repo manages is packages." Links stay core; the pkg-doctor divide stays under watch (note on 261108-standards-package-policy-handover).
- 2026-11-09: Closed (cancelled): the owner's calls are recorded in the log above (storage: watch, ceremony tools: keep, agy-jobs: move, links: keep). The storage trigger now lives in [261108-standards-vibes-scheduler](../open/261108-standards-vibes-scheduler.md) and the signals in code-organization `references/domains-to-repos.md`.
