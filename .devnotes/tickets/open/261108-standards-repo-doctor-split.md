---
title: "Demux pkg-doctor in place: repo half to repo-doctor, core package rules stay (repo job, small green passes)"
status: open
track: standards
created: 2026-11-08
updated: 2026-11-09
---

Owner approved 2026-11-08 ("approved"; record in `~/projects/vibes-package/.devnotes/tickets/open/261108-proposal-pkg-doctor-domain-split.md`). `packages/pkg-doctor` holds two domains. The package domain moves to vibes-package in move 3; the **repo domain stays here** as its own workspace, so move 3 carries no repo tooling.

**Diagnosis:** mixed domain (`packages/pkg-doctor` holds a repo domain and a package domain). The fix is broad and stable: split by domain, in place, with each rule and command tagged by layer. This ticket is the one home for that work; it absorbs [261109-standards-pkg-doctor-demux](../closed/261109-standards-pkg-doctor-demux.md) (superseded, same work).

**Revised 2026-11-09** ([261109-standards-layer-model](../closed/261109-standards-layer-model.md), owner
"approved"): nothing in pkg-doctor moves to vibes-package wholesale. The split is a demux in place
([261109-standards-pkg-doctor-demux](../closed/261109-standards-pkg-doctor-demux.md)): the **repo half** goes
to `packages/repo-doctor` (the map below, plus the workspace registration and manifest rules
`manifest`, `uv-*`, `python-virtual`, `node-internal-dep`, `dependency-level`, `lock-stale`,
`hooks`, `yarn-github-scope`, `cross-repo-link`; `link`/`pin`/`links`/`rename` per the
domain-split watch; `baseline`); the **core package rules** (shape rules, declared deps,
tests-layout, `new` with the base kinds) stay in vibes-repo, in pkg-doctor; storage goes to the
ops skills' tool. Only optional package rules leave, as a brand.

## The map

| Part | From | To |
| ---- | ---- | -- |
| `new-repo` | `pkg-doctor/src/repo/`, `commands/new-repo.ts`, `tests/repo/`, `docs/new-repo.md` | `packages/repo-doctor` (`repo-doctor new-repo`) |
| `gh` | `pkg-doctor/src/gh/`, `commands/gh.ts`, `tests/gh/`, `docs/gh.md` | `packages/repo-doctor` (`repo-doctor gh`) |
| `vibes.json` rule | `pkg-doctor/src/rules/vibes.ts`, `tests/rules/vibes.test.ts` | `repo-doctor` (checks the repo's config); `publish.ts` stays (it reads each workspace's manifest) |
| skills | `repo-create`, `gh-repo` | stay here, re-pointed at `repo-doctor` |

About 1,000 lines in `src/repo/` and `src/gh/`. `repo-doctor` uses pkg-doctor as a library for `new` (the examples it keeps) and for reading workspaces, so it needs a small exported surface from pkg-doctor first (workspace reading, `dropWorkspaces` inputs: `register.ts`, `workspaces.ts`, `toml.ts`).

## Plan: small green passes (a repo job each; `split-file`)

Wait for `standards` to be quiet and log `- REPO JOB: ...` per pass. `pkg-doctor new-repo` and `pkg-doctor gh` keep working throughout.

1. Done: fix the new-repo AGENTS.md defect first (prose naming `yarn check:workspaces`, `yarn dev:py`, `yarn dev` after the examples are dropped). Landed with a test.
2. Export from pkg-doctor the surface repo-doctor needs (`workspaces`, `register`, `toml`); no behavior change.
3. `pkg-doctor new ts-cli repo-doctor`-style scaffold: new workspace `packages/repo-doctor` with the CLI shell (`repo-doctor`, gunshi, `cli-feature`), ownership row, README; empty of commands except `--version`.
4. Move `gh` (smaller, no template coupling) with its tests and doc; callers in the same commit; `pkg-doctor gh` becomes an alias that prints where it went and runs it.
5. Move `new-repo` the same way; `pkg-doctor new-repo` an alias.
6. Move the `vibes.json` rule; `yarn check` runs `repo-doctor` beside `pkg-doctor`; the repo's own and customers' `check` scripts get the added step (customers: one line in each `check:packages`, tracked per repo).
7. Re-point `repo-create` and `gh-repo` skills, `docs/adopting.md`, AGENTS.md rows; release (`publish`).
8. One release later, remove the two aliases (no shims beyond that).

## Done when

- [x] new-repo AGENTS.md defect fixed first, with a test.
- [ ] `packages/repo-doctor` owns `new-repo`, `gh` and the `vibes.json` rule; pkg-doctor has none of them and its tests stay green.
- [ ] `pkg-doctor new-repo` / `gh` aliases for one release, then removed.
- [ ] Every pkg-doctor rule and command has a layer tag, and the repo half runs from repo-doctor; `storage` has its own home (the ops skills' tool).
- [ ] Customers' `check` scripts run both tools (a pointer ticket each, not work in their trees); `yarn check` and `yarn test` are green here.
- [ ] The repo half (above) is in repo-doctor and the core package rules are still in vibes-repo;
      vibes-package's move 3 is revised to carry only optional rules, as a brand.

## Log

- 2026-11-08: filed on the owner's approval. Pass 1 (the defect) landed on `feat/features-doctrine`; the split itself not started: it spans two new workspaces' worth of moves, a CLI shell and every customer's `check` script, so it waits for a quiet `standards` track. Only the defect fix is in.

- 2026-11-09 (from a deleted vibes-package report): `new-repo` snags to fix when it moves: `--keep` needs at least one example (a repo with no workspaces had to delete `example-py` and hand-edit the root `pyproject.toml`: wanted `--keep none`); the new AGENTS.md still carried app text (Astro check, `yarn dev`, Deno note), so `agents-md` failed on `yarn dev` and the 150-line budget, and the report of leftover example names missed the `yarn dev` line; the first commit in a fresh repo stages the whole tree, so it cannot be atomic (say so in repo-create); `uv`/`yarn check` print a VIRTUAL_ENV mismatch warning from another repo's shell. Also `new-repo` out of the box failing `agents-md` is in [261108-standards-py-model-package-template](../closed/261108-standards-py-model-package-template.md).
- 2026-11-09: recommended (owner call pending, domain-split watch): links group with repo-doctor in this split.
- 2026-11-09: revised to the layer-model decision: the repo half plus the registration and manifest rules go to repo-doctor; the core package rules stay in vibes-repo; the demux is 261109-standards-pkg-doctor-demux.
- 2026-11-09: reworked per the rubric review: merged with 261109-standards-pkg-doctor-demux (older id kept); diagnosis named, the demux's layer-tag and customer-check boxes carried over; the new-repo snags above belong to the new-repo pass.
