---
title: "Environment classes, explicit no-op, and a repo config file (vibes config)"
status: closed
track: standards
claimant: (open; filed by tecmo-super-bowl corpus-data)
created: 2026-11-07
updated: 2026-11-07
links:
  - ~/projects/vibes-model/docs/proposals/261107-model-packages-v1.md
  - ~/projects/vibes-model/.devnotes/tickets/open/261107-skills-labellers-as-package-code.md
---

Owner, 2026-11-07 (to tecmo's corpus-data session, on model packages): "vibes-repo needs policies
and core packages for managing these standard environment classes. We need a better name for the
5090 in that regard." And: "Recording the supported environments for any vibes-repo and
specifically for this repo. We should make a vibes config file a standard so that it's easy to
control these per-repo decisions. Rely on natural configs for viteplus and whatever other
decisions, do not gobble config that naturally lives elsewhere, but add a config contract for the
repo level decisions that cover the publishing strategy and the deployment targets and whatever
else we need to customize to support the types of repos we have here." Also: "we need to make
no-op explicit so that we don't get accidents in different environments."

The model-package proposal (linked) needs these classes for its per-model environment matrix and
its job contract; the classes are general, so they live here.

## Environment classes (proposal)

| Class | Generic idea | Today | Promise |
| ----- | ------------ | ----- | ------- |
| `local` | the developer's machine | the Mac (24 GiB, MPS) | immediate; memory-capped; shared by several agent sessions |
| `worker` | a job server you own, on your private network (Tailscale is a mesh VPN; the network is a "tailnet") | the 5090 host (Slurm) | queued, minutes; a sooner, more immediate async promise |
| `cloud` | rented compute placed on demand | RunPod | minutes just to place, then the run; billed per hour; needs a go |
| `ci` | checks and gates | commit hooks, test gates | seconds; never heavy |
| `app` | a deployed app's runtime | Cloudflare, Vercel, Firebase | request time; reads published data; never trains or labels |
| `agent` | hosted model calls driven by CLI or SDK | Codex (Terra, Sol, Luna), agy (Gemini), Claude SDK | per request; spends a quota |

So the 5090 is "the worker" (or a named one, `worker:5090`); RunPod is `cloud`. A repo may have
several of a class (two workers) under names.

**Explicit no-op.** Any command that is environment-sensitive declares, per class: `run`,
`queue:<class>` (hand off), `read` (published outputs only) or `no-op: <reason>`. A class with no
entry is a refusal with a message, never a silent skip and never a silent run. The core package
gives commands a helper for this, and `--env` (or detection) picks the class.

## A repo config file

One root file (name to decide: `vibes.json`, or `vibes.config.ts` if it needs code) for decisions
that are about the repo and live nowhere else:

- repo kind (template, library, app, data workbench) and the publishing strategy (none, tags,
  npm, a registry), which the `publish` skill reads;
- deployment targets per app (`app` class entries: host, project, environments);
- the environment classes the repo supports, with names and the facts a job needs (worker host
  and queue, cloud provider and price ceiling, local memory budget and reserve);
- shared-resource admission (the headroom gate, booking lines) and the archive root;
- index entries other skills read (for data repos: the model packages, from the model-package
  proposal).

Not in it: anything with a natural home (Vite+ config, `package.json`, `pyproject.toml`,
`uv.lock`, tsconfig, Slurm config). The file points at those, never copies them.

## Done when

- [x] Class names agreed (owner, 2026-11-07: approved; add a class only when a target is honestly none of these).
- [x] The no-op rule written into a skill (`toolchain` or `cli-feature`) with the helper in a core
      package.
- [x] The config contract written (schema, a reader in the core package, `pkg-doctor` checks it),
      with tecmo-super-bowl and football-scans as the first two filled in.

## Owner's answers (2026-11-07)

What the open questions above became:

- **Class names:** kept ("good names, keep").
- **The publishing strategy** (the config's publish section): accepted as three stages, one per
  environment, each a no-op with its reason when its precondition is missing: local (always),
  github (only with an upstream), web host (only with an app target; CI deploys). A repo opts
  out of GitHub fully with `publish.remote: "none"`; by default repos use GitHub for backup and
  orchestration. Written in the publish skill (The stages) and `vibes-publish release`.
- **Visibility:** private repos get private packages; public is a future, explicit decision.
- **Cross-repo:** pinned by default, linked by choice; remotes for repos with cross-repo
  customers; `@heygrady/<repo>-<package>` as the registry host's constraint, renamed on the
  first cross-repo customer (`pkg-doctor rename`). Written in the cross-repo skill.
- **ci:** the commit hooks set `VIBES_ENV=ci` for their gates ("CI is a key supported env").
- **cloud:** RunPod is disabled for now (the 5090 is available), with a spend ceiling of $10 a
  week: `disabled` (any environment; the helper refuses it with the reason) and `budgetPerWeek`
  (replacing `priceCeilingPerHour`; per-job hourly caps stay in the job files). football-scans
  and tecmo-super-bowl's `vibes.json` say so.
- **worker:5090** is on lease and may go away: `lease: true` (the helper gives a notice).
- **When a missing vibes.json becomes an error:** not answered; the recommendation stands
  (after the remaining repos adopt it; until then pkg-doctor warns).

## Log

- 2026-11-07: filed by tecmo-super-bowl corpus-data from the owner's model-package questions.
- 2026-11-07: owner approved the six class names (may grow). The service and job scheduler incubate in vibes-model's rig core; owner: honestly it probably lives partly here or in a job-scheduler repo, so its job contract is kept explicit for a later move.
- 2026-11-07 standards: built. `packages/vibes-config` (schema, reader, `checkHomes`, classes,
  `detectEnv`/`decide`/`guard`, 22 tests) and `packages/vibes-config-py` (9 pytest); pkg-doctor
  `vibes-config` and `vibes-home` rules, `pin` defaults from `vibes.json`, `new-repo` rewrites the
  template's `vibes.json`; publish `release` pushes by `publish.push`. Skills: toolchain
  (Repo config section, `references/vibes-config.md`), cli-feature (Explicit no-op),
  cross-repo, publish, agents-doctor, repo-create. `vibes.json` in vibes-repo, text-geometry,
  football-scans, tecmo-super-bowl; `@heygrady/vibes-config` is a new standing link
  (`docs/adopting.md` 1a). Answered vibes-model's (was data-labelling-skill) ticket. Customer-
  visible: pkg-doctor warns `vibes-config` until a repo has `vibes.json`, and a repo linking
  pkg-doctor must also link vibes-config or `yarn` fails.
- 2026-11-07 standards: the owner's answers applied (above): schema (`publish.remote` none,
  `publish.prs`, `disabled`, `lease`, `budgetPerWeek`), the helper in both languages, git-hooks
  `VIBES_ENV=ci`, `vibes-publish release` as stages (tested on temp repos with a bare remote and
  a stub `gh`), `pkg-doctor rename`, the cross-repo, publish and toolchain docs. Closed.
