---
title: "Layer model: repo/workspace, package, package brand; assess where each skill, rule and tool belongs"
status: closed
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

- [x] Assessment (no moves): every skill, pkg-doctor rule and command, code-rules rule, flow and
      publish step sorted into repo/workspace, package or brand; each mixed one named with its
      demux; each integration point named with its owner (the layer that defines the slot).
- [x] The extension point for brands: how a brand repo supplies its kinds, templates, rules and
      ceremony steps to the package and repo tools (py-model-package is the first case).
- [x] Owner reads it and decides; 261108-standards-package-policy-handover and
      261108-standards-repo-doctor-split are revised to match.

## Assessment, 2026-11-09 (Opus; no moves)

Layers: **R** repo/workspace, **P** package, **B** brand. "R→P" means R defines the slot and P
fills it. Workflow and storage ops are R, but they are outside the workspace contract.

### Skills

| Skill | Layer | Mixed? Demux |
| ----- | ----- | ------------ |
| work-loop, board-upkeep, record-decision, repo-create, gh-repo | R | pure |
| commit-everything | R | pure; groups by workspace (slot: the workspace boundary, R) |
| agents-doctor | R | pure; a nested AGENTS.md for a package is an R slot |
| disk-upkeep, local-upkeep | R (ops) | pure |
| archive-upkeep | R (ops) + B | publishing models and label datasets to HF is the model brand's release step; it moves to B's release slot |
| agy-jobs | none | repo-specific; already going to vibes-model (261109-standards-agy-jobs-to-vibes-model) |
| cross-repo | R | pure (repo to repo); the naming rule `@heygrady/<repo>-<folder>` and the `<folder>@<version>` tags are R's naming of P |
| toolchain | R + P | R: root commands, fan-out, Yarn/uv registration, storage layout. P: a package's scripts and vp/pytest config. Demux: the command contract (R) defines the names; a package fills them |
| code-organization | R + P | R: domains owned by workspaces, apps/packages/tools, dependency direction, ownership map, cross-workspace imports, new package or new repo. P: inside a package (entry files, `features/`, folders, file size, internal imports). The P half already duplicates vibes-package `docs/domains.md` |
| split-file | P | pure; "into another or a new package" hands off to R (package-create) |
| package-doctor | P | registration and the ownership row are R checks it calls |
| package-create | R + P + B | R: does it deserve a workspace, where, ownership row. P: make it. B: choose the kind |
| test-doctor | P | pure |
| test-tiers | R + P | R: tier names, root fan-out, CI and commit gates. P: declare `test:slow`/`test:e2e`, the stated need, keeping fast tests fast |
| publish | R (+P, B slots) | R: when and where (stages, environments, destinations, version commit). P: changeset scope, CHANGELOG, tag, publishable manifest. B: extra release steps |
| cli-feature | P (kind) | the ts-cli/py-cli kind's skill; see brands below |

### Tools

| Tool: item | Layer | Notes |
| ---------- | ----- | ----- |
| pkg-doctor `check`, `fix` | R + P (+ops) | They run every rule below together. Demux: per-layer rule sets |
| pkg-doctor `baseline` | R | loose mode, generic over rules |
| pkg-doctor `new` | P (R, B slots) | R slot: registration and ownership row. B slot: the kinds (`TEMPLATES`) |
| pkg-doctor `new-repo`, `gh` | R | already planned for repo-doctor |
| pkg-doctor `link`, `pin`, `links`, `rename` | R (cross-repo) | They edit a consumer's manifest through its dependency slot. flow's ceremony already imports them (`pinMany`, `latestTag`) |
| pkg-doctor `storage` | R (ops) | not a package concern at all; belongs with disk/local-upkeep |
| rules `manifest`, `uv-member`, `uv-root-dependency`, `uv-source`, `python-virtual`, `node-internal-dep`, `dependency-level`, `lock-stale` | R | the workspace contract: what a workspace is and how it is registered |
| rules `hooks`, `vibes-config`/`vibes-home`/`vibes-ci`/`config`, `yarn-github-scope`, `cross-repo-link` | R | |
| rules `node-name`, `python-name`, `python-requires` | R→P | the sibling-naming prefix and the root's `requires-python` are R facts, checked on P |
| rules `node-esm`, `node-exports`, `node-entry`, `python-layout`, `python-build`, `tests-layout`, `deno-only`, `dependency-undeclared`, `dependency-unused` | P | the package's insides |
| rules `slow-script`, `e2e-script` | R→P | P's side of R's tier contract |
| rule `publish` | R→P | R decides whether the repo publishes; P owns the publishable manifest |
| rules `storage-*` | R (ops) | |
| code-rules `agents-md`, `ownership-map`, `dependency-direction`, `import-boundary`, `root-scripts`, `root-fanout` | R | `import-boundary` enforces P's surface (P defines the surface; R allows only it across workspaces) |
| code-rules `re-exports`, `single-module-folder`, `bucket-name`, `file-size` | P | |
| code-rules `main-guard` | P (kind) | inferred from `bin`/`[project.scripts]` because no kind is recorded |
| flow `branch`, `commit`, `finish`, `ceremony`, `hold`/`unhold`, `log`, `status`, `run` | R | `commit` groups by workspace; ceremony's pin step is cross-repo (R) |
| publish: changeset (post-commit hook) | R→P | the commit scope is the package folder |
| publish: version | R→P | R: one `chore(version)` commit. P: per-package bump, CHANGELOG, `<folder>@<version>` tag |
| publish: release local/github/web | R | destinations come from `vibes.json` |
| publish: release action per package (registry for TS, tag for Python) | P | B adds steps (model to HF) |
| git-hooks (format, gates, pre-push) | R | |

### Integration points (slot, and the layer that defines it)

1. **Workspace slot** (R): where a workspace lives, registration, ownership row, sibling naming, `requires-python`. P supplies a manifest.
2. **Command contract** (R, toolchain `references/commands.md`): root names and fan-out, including the tiers. P supplies scripts.
3. **Public surface** (P defines it: `index.ts`/`exports`/`__init__`). R enforces that cross-workspace imports go only through it, and the dependency direction.
4. **Package skeleton** (P): what every package exposes (manifest, README, `docs/`, `tests/`, src layout, entry). This is the brand↔package contract.
5. **Release** (R): stages, destinations, the version commit, the tag format. P: changelog and publishable manifest. B: extra steps.
6. **Cross-repo names and tags** (R).
7. **Commit grouping** (R, by workspace folder).

### Brand extension point (proposal)

- **Record the kind on the package.** Today it is lost after `new`. Put it in the manifest: `package.json` `"vibes": { "kind": "ts-cli" }`, or pyproject `[tool.vibes] kind = "py-model-package"`. Rules then key on the kind instead of guessing (`main-guard` stops reading `bin`).
- **A brand is a TS package in its own repo** (for example vibes-model's `@heygrady/vibes-model-brand`), pinned like any standard tool. It exports:
  - `kinds`: `{ describe, language, make(ctx) → PlannedFile[] }`, the same shape as `TEMPLATES`/`MAKERS` today;
  - `rules`: `{ id, kinds, check(workspace) → Finding[] }`;
  - `release` steps: `(pkg, env) → step | explicit no-op`, run inside publish's stage for that environment;
  - the names of its skills.
- **The repo declares its brands in `vibes.json`** (`"brands": [...]`). This is a new key, and it is needed: no existing key names a set of extensions. pkg-doctor `new --list`, pkg-doctor `check` and publish `release` load the declared brands, and so do code-rules if a rule needs it. A built-in kind is just a brand that ships inside P.
- **Skills:** a brand ships its own skills (vibes-model's `model-package`), linked the usual way. package-create's "pick a kind" step reads `new --list`.
- **Test cases:**
  - **py-model-package is a brand.** It depends on rig-core, the `model-package` skill and an HF release, so it moves to vibes-model behind this interface.
  - **CLI is not a brand.** It has no foreign runtime contract and no domain ceremony, and the standard's own tools are all CLIs. It is a **base kind of P**, registered through the same interface: that proves the interface without a second repo. `cli-feature` and `main-guard` become the CLI kind's skill and rule.

### Diagnoses

| Thing | Diagnosis | Why, and the move |
| ----- | --------- | ----------------- |
| pkg-doctor | **mixed domain to demux** | About 6,800 lines: workspace policy (R), package shape and kinds (P), cross-repo links (R), storage (ops), new-repo and gh (R). This matches the owner's "repo defines the workspace management contract": the R half (registration and manifest rules, `vibes.json`, hooks, yarnrc, links, new-repo, gh, baseline) is repo-doctor; storage goes to its ops skill's tool. What is left is P: `new` with its kinds, the shape rules, the declared-deps rules, tests-layout and the brand interface. Demux in place first; whether P's tool then lives in vibes-package is a separate placement call |
| publish | **subdomain owned by parent** (R) | A coherent repo ceremony that iterates packages. It stays whole in vibes-repo. Name its P slot (changeset scope, CHANGELOG, tag, publishable manifest) and its B slot (release steps) |
| code-organization | **mixed domain to demux** | R half (domains to workspaces, direction, ownership, cross-workspace imports, package or repo) stays. P half (insides) joins split-file and vibes-package `domains.md`, where it is already duplicated. code-rules stays one tool ("code is core") with its rules tagged by layer |
| test-tiers | **bad split to re-absorb** | It is split by topic, across layers. Tier names, fan-out and gates go into toolchain's command contract and work-loop (R); declaring tiers and the stated need go into test-doctor (P). Keep at most a stub pointing at both |

Consequence for box 3 (as proposed; the Decision below changes the pkg-doctor half): the
repo-doctor split grows (registration and manifest rules, links, baseline; storage to ops);
py-model-package goes to vibes-model as the first brand, not to vibes-package.

### Decision, 2026-11-09 (owner: "approved")

The workspace owns the core package rules: the package<->workspace contract (the shape every
package exposes, `new` with the base kinds ts, py, ts-cli, py-cli) stays in vibes-repo's tools.
vibes-package keeps the optional package opt-ins and plugs in through the brand extension point,
like any brand; no repo cycle (the slot's definer owns its minimum contract). Revisit whether
vibes-package stands on its own once the extension point exists; if not, re-absorb it.
Follow-ups: [261109-standards-pkg-doctor-demux](261109-standards-pkg-doctor-demux.md),
[261109-standards-package-kind-in-manifest](../open/261109-standards-package-kind-in-manifest.md),
[261109-standards-brand-extension-point](../open/261109-standards-brand-extension-point.md),
[261109-standards-test-tiers-reabsorb](../closed/261109-standards-test-tiers-reabsorb.md),
[261109-standards-code-organization-demux](../open/261109-standards-code-organization-demux.md).

## Log

- 2026-11-09: filed from the owner's note; the handover's pkg-doctor half is on hold meanwhile.
- 2026-11-09: assessment and brand extension point written (Opus), sections above.
- 2026-11-09, owner on "package checks run inside repo-doctor's workspace walk": "This is a vote for pluggability. We can outsource those rules to another repo if we want to. This would make vibes-package a core dependency of vibes-repo and those rules live in the package repo and are used in the repo repo. Or we skip the ceremony and admit that workspace owns these core rules and keep in package repo the stuff that is not core and is optional based on whatever package opt-ins a customer repo adopts." Coordinator recommended the second (no repo cycle; vibes-package becomes the first plugin through the brand extension point; then test whether it stands on its own).
- 2026-11-09, owner: "approved" (the second option). The handover and the repo-doctor split are revised to match; five follow-up tickets filed (Decision section). All boxes done; close when the owner has read the revisions.
- 2026-11-09: all done-when boxes ticked. Closed; board row none (not on the board).
