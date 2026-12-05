---
title: "Demux pkg-doctor in place: repo half to repo-doctor, core package rules stay (repo job, small green passes)"
status: closed
track: standards
created: 2026-11-08
updated: 2026-12-04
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

## Plan (owner approved passes 0-2, 2026-11-09; supersedes the earlier step list)

**Shape.** The direction is **pkg-doctor → repo-doctor**: the package layer depends on the repo layer, which defines its slot.
- `repo-doctor` owns:
  - workspace discovery and registration (`workspaces.ts`, `toml.ts`, `register.ts`);
  - the repo rules: `manifest`, `folder-name`, `yarn-workspace`, `uv-*`, `python-virtual`, `node-internal-dep`, `dependency-level`, `lock-stale`, `hooks`, `vibes-*`, `config`, `yarn-github-scope`, `cross-repo-link`;
  - the commands `links`, `link`, `pin`, `unlink`, `rename`, `gh`, `new-repo` and `storage`.
- `pkg-doctor` keeps:
  - the core package rules: `node-*` shape, `python-*` shape, `deno-only`, `tests-layout`, `tests`, `readme`, `docs`, `publish`, `dependency-unused` and `-undeclared`;
  - `new` with its kinds;
  - `check`, `fix` and `baseline` as the **umbrella**: they run repo-doctor's checks as a library and merge the findings.
- **Two corrections to the ticket:**
  - **No cycle.** `new-repo` needs only `register`, `toml` and `workspaces`, not the templates (checked in `src/repo/*.ts`). Once those move, repo-doctor needs nothing from pkg-doctor.
  - **No customer script changes.** `yarn pkg-doctor` stays the one check, so the ticket's step 6 edit to every customer's `check` script is not needed.

**Today's consumers of pkg-doctor:** flow only, in four files:
- `links.ts` and `status.ts`: `findLinks`, `Link`;
- `features/commit/groups.ts`: `findWorkspaceDirs`;
- `features/ceremony/pin.ts`: `latestTag`, `link`, `pinMany`, `readHost`.

Each move updates those imports in the same commit. There are no re-export shims.

### Passes (each a repo job: `- REPO JOB:` log line, green at the end, shippable)

| # | Pass | Tests | Release |
| - | ---- | ----- | ------- |
| 0 | **Layer tags.** A `RULES` map of rule to `repo` or `package` (it replaces the plain list in `loose.ts`); a Layer column in the README table. No behavior change. | Every finding's rule is in the map, and every map entry has a layer (a registry test). | with 1 |
| 1 | **Scaffold** `packages/repo-doctor` (`pkg-doctor new ts-cli`): CLI shell, `--version`, ownership row, README, `docs/run.md`. Named `@heygrady/repo-doctor`, like the standard's other tools. | The CLI's help, version and usage. | R1 |
| 2 | **Foundation**: move `workspaces.ts`, `toml.ts` and `register.ts`, with their tests. pkg-doctor and flow import them from repo-doctor. | The moved tests; pkg-doctor's suite unchanged and green. | R1 (minor bumps: pkg-doctor, flow, repo-doctor) |
| 3 | **`gh`**, with its tests and `docs/gh.md`. `pkg-doctor gh` becomes an alias that calls it **in-process** and prints `moved: yarn repo-doctor gh`. | The moved tests; the alias's line and exit code. | R2 |
| 4 | **`new-repo`**, the same way. Fix its logged snags in the same pass, each test-first: `--keep none`, the app text left in AGENTS.md, and the `yarn dev` mention that the leftover-names report missed. | The moved tests plus the snag tests. | R2 |
| 5 | **The links group** (`links`, `link`, `pin`, `unlink`, `rename`, `links/`, the `cross-repo-link` and `yarn-github-scope` rules, `fixYarnrc`), each with an alias. flow's `pin.ts` and `links.ts` import from repo-doctor. | The moved `tests/links/*`; flow's pin and status tests unchanged. | R3 |
| 6 | **Repo rules**, moved into repo-doctor's `checkRepo()` / `fixRepo()`. `pkg-doctor check` and `fix` call them and merge, so the output and rule ids are unchanged. `repo-doctor check` runs the repo half alone. The baseline keeps one file, keyed by rule (`pkg-doctor.baseline.json`). | A golden test: `pkg-doctor check` on a fixture repo gives the same findings before and after. Plus `repo-doctor check` alone. | R4 |
| 7 | **`storage`**: to repo-doctor for now (repo-layer ops; about 360 lines), with an alias. It gets its own tool only if the disk, local and archive ceremonies grow one. | The moved `tests/storage`. | R4 |
| 8 | **Repoint the docs and skills** in one pass: cross-repo, toolchain, repo-create (+ `references/adopting.md`), gh-repo, package-doctor, work-loop `choices.md`, `docs/adopting.md`, the AGENTS.md package rows. Read the open reports that name each skill first. | Links resolve; skills under 200 lines. | R4 |
| 9 | **Customers:** a pointer ticket each, "add `@heygrady/repo-doctor` as a devDependency (or a standing `portal:`) before the aliases go". Optional: a pkg-doctor warning `repo-doctor-missing` when the bin is not a direct dependency. | the warning, if built | R4 |
| 10 | **Remove the aliases**, one release after R4. | Each alias route is gone (usage, exit 2). | R5 |

### What customers see

- **R1-R4:** nothing changes. `yarn pkg-doctor`, `fix` and `baseline` give the same findings, and the moved commands still work through pkg-doctor with one `moved:` line.
- **R4 onward:** a pointer ticket to add `@heygrady/repo-doctor`. Yarn exposes only direct dependencies' bins, so the alias runs the code in-process until then.
- **R5:** `pkg-doctor gh`, `links` and the rest are gone; they run under `repo-doctor`. Customers pinned at `^0.x` stay on the old minor until they bump: the caret on 0.x does not cross a minor.

### Kept shippable

- Every pass ends green and is released or releasable by the ceremony.
- Moves of code and tests come with their callers in the same commit, and no behavior changes until R5.
- flow, pkg-doctor and repo-doctor bump in the same release whenever an import moves.

### Decision left for the owner (later)

Today the umbrella is `pkg-doctor`, because the package layer depends on the repo layer. When the brand extension point lands, flip it: `repo-doctor check` becomes the entry and loads pkg-doctor's core rules as its built-in rule set. That is the layer model's "repo defines the slot, package plugs in", and `pkg-doctor check` then becomes the alias.

Earlier step list, kept for its record: pass 1 of it (the new-repo AGENTS.md defect) landed
2026-11-08 with a test; the rest is the table above.

## Done when

- [x] Pass 0: layer tags and the registry test.
- [x] Pass 1: `packages/repo-doctor` scaffolded.
- [x] Pass 2: the foundation (`workspaces`, `toml`, `register`) in repo-doctor; flow repointed.
- [x] Pass 3: `gh` in repo-doctor; `pkg-doctor gh` an in-process alias with its `moved:` line.
- [x] Pass 4: `new-repo` in repo-doctor, with an alias; its snags fixed test-first.
- [x] Pass 5: the links group in repo-doctor, each command with an alias; flow repointed.
- [x] Pass 6: the repo rules in repo-doctor's `checkRepo()` / `fixRepo()`; `repo-doctor check`; the golden test.
- [x] Pass 7: `storage` in repo-doctor, with an alias.
- [x] Pass 8: skills, docs, AGENTS.md and the packages' docs name `repo-doctor <command>` for the moved commands, with the alias note once per skill.
- [x] Pass 9 (the warning): `repo-doctor-missing` in repo-doctor, fixable when the matching range or linked checkout is known; the code's hints name `repo-doctor <command>`.

- [x] new-repo AGENTS.md defect fixed first, with a test.
- [x] `packages/repo-doctor` owns `new-repo`, `gh` and the `vibes.json` rule; pkg-doctor has none of them and its tests stay green. (Checked 2026-12-04: only the alias routes in `pkg-doctor/src/cli.ts` remain, the next box.)
- [x] Pass 10: the pkg-doctor alias routes (`MOVED`, the `moved:` line) are removed; an old name now exits 2 ("no such folder"). Released as a breaking bump of pkg-doctor.
- [x] Every pkg-doctor rule and command has a layer tag, and the repo half runs from repo-doctor; `storage` has its own home (the ops skills' tool). (`pkg-doctor/src/layers.ts`, `repo-doctor check`, `repo-doctor storage`.)
- [x] Customers' `check` scripts run both tools (a pointer ticket each, not work in their trees); `yarn check` and `yarn test` are green here. (`check:packages` runs `pkg-doctor`, which runs `checkRepo` first; every customer with a root `package.json` declares `@heygrady/repo-doctor`, 2026-12-04.)
- [x] The repo half (above) is in repo-doctor and the core package rules are still in vibes-repo. (The last part, vibes-package's move 3 revised to carry only optional rules as a brand, moved to [261109-standards-brand-extension-point](261109-standards-brand-extension-point.md), its last box.)

## Log

- 2026-11-08: filed on the owner's approval. Pass 1 (the defect) landed on `feat/features-doctrine`; the split itself not started: it spans two new workspaces' worth of moves, a CLI shell and every customer's `check` script, so it waits for a quiet `standards` track. Only the defect fix is in.

- 2026-11-09 (from a deleted vibes-package report): `new-repo` snags to fix when it moves: `--keep` needs at least one example (a repo with no workspaces had to delete `example-py` and hand-edit the root `pyproject.toml`: wanted `--keep none`); the new AGENTS.md still carried app text (Astro check, `yarn dev`, Deno note), so `agents-md` failed on `yarn dev` and the 150-line budget, and the report of leftover example names missed the `yarn dev` line; the first commit in a fresh repo stages the whole tree, so it cannot be atomic (say so in repo-create); `uv`/`yarn check` print a VIRTUAL_ENV mismatch warning from another repo's shell. Also `new-repo` out of the box failing `agents-md` is in [261108-standards-py-model-package-template](../closed/261108-standards-py-model-package-template.md).
- 2026-11-09: recommended (owner call pending, domain-split watch): links group with repo-doctor in this split.
- 2026-11-09: revised to the layer-model decision: the repo half plus the registration and manifest rules go to repo-doctor; the core package rules stay in vibes-repo; the demux is 261109-standards-pkg-doctor-demux.
- 2026-11-09: reworked per the rubric review: merged with 261109-standards-pkg-doctor-demux (older id kept); diagnosis named, the demux's layer-tag and customer-check boxes carried over; the new-repo snags above belong to the new-repo pass.
- 2026-11-09: passes 0-2 built on `feat/repo-doctor-foundation`, gates green. Pass 0: `src/layers.ts` maps every rule id to `repo` or `package`, `Finding.rule` is typed by it (an unregistered id fails the type check), `RULES` (the `off` list) is unchanged; the README table has a Layer column and rows for `node-name`, `python-name`, `hooks`, `config`. Pass 1: `packages/repo-doctor` from `pkg-doctor new ts-cli` (the template omits `license` and `repository`; added by hand). Pass 2: `workspaces`, `toml`, `register` moved; pkg-doctor and flow import them from `@heygrady/repo-doctor`; pkg-doctor no longer re-exports them (nothing outside vibes-repo imported them). repo-doctor must be tagged in the same release as pkg-doctor and flow, since the published pkg-doctor now depends on it.
- 2026-11-09: passes 3-5 built on `feat/repo-doctor-commands`, gates green (`yarn check`, `yarn test`: 553 TS tests). Moved to repo-doctor with their tests and docs: `gh` (`src/gh/`, `docs/gh.md`), `new-repo` (`src/new-repo/`, `docs/new-repo.md`), the links group (`src/links/`, `docs/links.md`; `link`, `pin`, `unlink`, `links`, `rename`, the shared `commands/sync.ts`). `pkg-doctor <moved command>` prints `moved: yarn repo-doctor <command>` on stderr and runs repo-doctor's `main` in-process, same exit code; `pkg-doctor --help` lists them as moved. Forced along by imports, to avoid a cycle: `src/skills/` (`linkSkills`, the catalog; `pin` and `links` use them; the `pkg-doctor skills` command and the `skills-catalog` rule stay and import them), and `normalize`/`pyDeclared`/`externalSources` (`src/py-declared.ts`; pkg-doctor's `deps/` imports them). The `yarn-github-scope` and `cross-repo-link` rule files stay in pkg-doctor (they build pkg-doctor's `Finding`) and read repo-doctor's `yarnrcMissing`, `fixYarnrc` and `findLinks`. flow imports from `@heygrady/repo-doctor` and no longer depends on pkg-doctor. new-repo snags fixed test-first: `--keep none`; AGENTS.md's "the app's check" and the bold dev-server paragraph dropped with the apps; the leftover report now also matches what prose calls a dropped example (`Astro`, `Playwright`, `FastAPI`), so the kept `yarn dev` row naming the Astro server is listed. Not fixed: the Deno bullet (toolchain policy, not app text) and the first commit staging the whole tree (repo-create prose, pass 8). Hints in moved output still say `pkg-doctor <command>` (customers lack the repo-doctor bin until pass 9); pass 8 repoints them with the skills. Release: repo-doctor, pkg-doctor and flow bump together.
- 2026-11-09: passes 6-7 built on `feat/repo-doctor-rules`, gates green (`yarn check`, `yarn test`: 567 TS tests). Golden test first (`pkg-doctor/tests/golden.test.ts`, `tests/golden/check.txt`): `checkWorkspaces` on one repo tripping 30+ rules of both layers, findings compared message for message, sorted; it passed unchanged after the move. Moved to repo-doctor with their tests: the rule files `manifest`, `registration`, `hooks`, `links` (`cross-repo-link`), `yarnrc` (`yarn-github-scope`), `vibes`; `deps/level.ts`, `deps/locks.ts` and, forced by imports, the helpers both layers read (`exceptions`, `declared`, `ts-imports`, `files`); `node-internal-dep` and `python-virtual` out of `checkNode`/`checkPython` into `rules/members.ts`. `src/finding.ts` holds `REPO_RULES`, `Finding<R>` and `formatFindings`; pkg-doctor's `Finding` is `Finding<RuleId>` and `LAYERS` is built from `REPO_RULES` plus its `PACKAGE_RULES`. `pkg-doctor check`/`fix`/`baseline` run `checkRepo` then the package rules (one list, one baseline); `fix` hands repo findings to `fixRepo`. `config` (loose mode's own `pkg-doctor.json` checks) stays emitted by pkg-doctor's `loose.ts`; the exceptions' `config` findings come from `checkRepo`. Changes visible to a user: the findings print repo layer first, then package (same set); fixing `node-esm` no longer also rewrites internal deps to `workspace:*`, nor fixing `node-internal-dep` add `"type": "module"` (each rule fixes its own). `repo-doctor check` is strict (no `off`, no baseline: those are the umbrella's). Pass 7: `storage` (`src/storage/`, its command, tests, `docs/storage.md`) moved; `pkg-doctor storage` is an alias. Skills still say `pkg-doctor storage` (pass 8).
- 2026-11-09: pass 8 on `docs/repo-doctor-repoint`, `yarn check` green, links resolve. Repointed to `yarn repo-doctor <command>` (gh, secrets, protect, new-repo, link, pin, unlink, links, rename, storage): skills cross-repo, gh-repo (+ `references/local-secrets.md`: `registry`, the `home secrets` and `registry config` rows), repo-create (+ `references/adopting.md`; `--keep none`; the first commit is the one non-atomic commit, from the pass 4 snag), local-, archive- and disk-upkeep (+ `asset-record.md`), toolchain refs (sharing, storage, commands, dependencies, vibes-config), work-loop refs (github-mode, choices), code-organization `domains-to-repos.md`; `docs/adopting.md`; AGENTS.md (pkg-doctor row drops `storage`, repo-doctor row lists its commands; the pin rule); pkg-doctor README and `docs/create.md`, repo-doctor `docs/skills.md` and `docs/links.md` (stale pass-6 lines), vibes-config `docs/vibes-config.md`, vibes-config-py README. One alias note per skill: `yarn pkg-doctor <command>` works until the repo adds `@heygrady/repo-doctor` (`registry` is new, no alias). package-doctor needed nothing (it names only the umbrella). Hints printed by code still say pkg-doctor (pass 9).
- 2026-11-09: pass 9 pointers filed (customers add `@heygrady/repo-doctor` as a root devDependency before the aliases go; skills now say `yarn repo-doctor`): vibes-model (also reached as data-labelling-skill) `.devnotes/tickets/open/261109-skills-add-repo-doctor.md`; stock-vibes.vibes-adoption `261109-repo-add-repo-doctor.md`; vibes-package `261109-policy-add-repo-doctor.md`; tecmo-super-bowl `261109-standard-add-repo-doctor.md`; football-scans extended `261107-repo-cross-repo-policy.md`; text-geometry extended `261109-repo-link-repo-doctor.md`. sklearn-emeans already declares repo-doctor (no pointer). Log line in each repo's 2026-11-09 log; nothing committed there.
- 2026-11-09: pass 9 warning on `feat/repo-doctor-customers`, gates green (`yarn check`, `yarn test`: 580 TS tests). `repo-doctor-missing` (`repo-doctor/src/rules/repo-doctor-dep.ts`, in `REPO_RULES`, `checkRepo`/`fixRepo`, the pkg-doctor README table): a warning when the root declares `@heygrady/pkg-doctor` but not `@heygrady/repo-doctor`; the host (a workspace named repo-doctor) is exempt. Fixable when the fix matches pkg-doctor's declaration: a range gets the version the installed pkg-doctor's published manifest depends on, with pkg-doctor's prefix; a `portal:` pkg-doctor gets `"*"` and a portal to the repo-doctor checkout beside it. Otherwise warn only (today's customers: their installed pkg-doctor predates repo-doctor). Printed hints repointed to `repo-doctor <command>`: `cross-repo-link` (pin, link-set), `links` (link-set `warn:`, `behind: (repo-doctor pin --latest)`), the skills link lines, py link refusal, rename's consumer note, new-repo's `gh secrets`/`gh protect` and its log line; also flow's finish refusal and next-step and publish's links guard and release refusal. The `moved:` alias line stays (pass 10).
- 2026-12-04: triage 2, checked against the code. Boxes 1, 3, 4 ticked. Left, size S: pass 10, remove the `pkg-doctor` alias routes (`MOVED` in `cli.ts`, the `moved:` line) now that vibes-repo-example, stock-vibes, vibes-model, vibes-package, tecmo and football-scans all declare repo-doctor; and the last box, vibes-package's move 3 revision, which the brand ticket carries ([261109-standards-brand-extension-point](261109-standards-brand-extension-point.md), its last box). Release the removal as a breaking bump of pkg-doctor.
- 2026-12-04: pass 10 done on `chore/burndown-smalls`: `MOVED`, the `moved:` line and the in-process hand-over are out of `pkg-doctor/src/cli.ts`; `pkg-doctor gh` (and the rest) now exit 2 ("no such folder"). Tests, run.md and README updated; skills and docs that said "until the repo adds repo-doctor" lose the alias note. Outside callers still using `pkg-doctor <moved>` (not edited, other repos): football-scans `package.json` script `check:storage` (`pkg-doctor storage`), its AGENTS.md, `docs/storage.md`, `docs/ci.md`, PR template, `.agents/trust.md`, track storage; tecmo `.github/workflows/ci.yml` comment (`pkg-doctor gh secrets`); stock-vibes ADR 0016 (history). Closed; the brand ticket carries the one remaining item.
