# Dependency ownership: packages own their deps and tooling

Track: standards. Filed by tecmo-super-bowl corpus-data, 2026-11-07, on the owner's direction.

## Why

tecmo's new `packages/span-models` put a cross-repo path source (`rig-core`) in the root
`pyproject.toml` instead of the package's own, and the lock went stale (`uv lock --offline` could
not resolve). The owner's rulings:

- "Never have an out of date lock." A change that touches dependencies leaves the lock right in the
  same change (`uv lock`, `yarn`), online if it has to be.
- "Packages own their deps and tooling." As in neat-js: a package declares its contract, its
  dependencies (including its TypeScript), and package scripts that mirror the repo-level CI and
  dev contract.
- Vite+ moves the workspace-level build tools and configs to the repo root, managed by Vite+'s
  policies; we follow that division. Repo-root things in the root manifest, package things in the
  package. The boundary is clear but undocumented.
- Wondering whether this is a "yarn-uv integration": one contract written once, translated from
  Yarn/TS workspaces to the uv workspace.

## Done when

- [x] **Definitely: a policy** (toolchain skill, likely a `references/dependencies.md`) on where a
      dependency belongs and how to comply with the Yarn, uv and Vite+ workspace and repo contracts:
      - package-level: runtime and build deps, its own `[tool.uv.sources]` (path, git, cross-repo
        links), scripts mirroring the root contract;
      - root-level: Vite+ and workspace tooling, the dev group (ruff, ty, pytest), workspace
        member registration (`{ workspace = true }`), shared tool settings;
      - the Yarn ↔ uv translation table (dependencies, dev deps, `workspace:*` ↔
        `{ workspace = true }`, `portal:`/link ↔ editable path source, catalog/resolutions ↔
        constraints/overrides);
      - locks are never stale: the change that edits a manifest updates its lock.
- [x] **Nice-to-have: repo lint warnings** for wrong-level or poor package management, in
      pkg-doctor: a source or dep declared at the root that only one member uses (wrong level);
      a lock out of date with the manifests (`uv lock --check`, `yarn install --immutable`
      dry); orphans (declared but never imported, imported but undeclared), depcheck-style.
      depcheck has many false positives, so it ships with a documented exceptions list
      (calibrated, like the lint baseline): the exceptions make the contract explicit. No such
      tool known for uv: write one (imports vs `[project].dependencies` per member).
- [x] First customer: tecmo's `span-models` (move `rig-core` into its pyproject, `uv lock`).

## Log

- 2026-11-07 filed. Note for whoever builds the lint: pkg-doctor's `uv-root-dependency` already
  wants each member as a root dependency; tecmo's root has no `[project]` block, so it flags
  `span-models` (registration writes one with `fix`).
- 2026-11-07 tecmo first customer done: `rig-core` source moved to `packages/span-models/pyproject.toml`
  (path relative to the member), `pkg-doctor fix --rule uv-root-dependency` wrote a root
  `[project]` listing every member (it registered all of tecmo's, not just span-models), online
  `uv lock` resolved (the earlier failure was offline only), `yarn check` green. Findings for the
  policy: (1) a transitive cross-repo link: rig-core depends on `vibes-config` by path, so tecmo's
  lock reaches into vibes-repo too, and `pkg-doctor`'s `cross-repo-link` only names the direct one;
  (2) vibes-config-py builds with hatchling, the rest with `uv_build`; an offline gate fails until
  the backend is cached, so the policy should name one build backend (or `uv sync --inexact` online
  once after any lock change); (3) uv sync is exact, so the relock step must not be a bare
  `uv sync` in a shared env (it would remove other sessions' extras); `--inexact` after relock.
- 2026-11-07 done. Policy: `skills/toolchain/references/dependencies.md` (package level vs root level, Yarn/uv translation table, "locks are never stale"); every uv claim checked with uv 0.13.7 / Yarn 4.18.1 in temp projects; cross-repo skill, `commands.md`, `sharing.md`, toolchain SKILL.md and package-doctor SKILL.md point there. Verified: members inherit root `[tool.uv.sources]` and a member's own source wins; root `uv sync` never installs a member's dev group (test-only Python deps go in the root dev group); member `constraint-dependencies`/`override-dependencies` are ignored; a virtual root (no `[project]`) syncs every member and takes their extras.
- 2026-11-07 `pkg-doctor link` (and cross-repo docs) now write a Python path source into the declaring member's pyproject (as `uv add --package <m> --editable`), drop the root's old line, keep one root line only when 2+ members declare it, refuse when none does unless `--to <member>`; then `uv lock` and `uv sync --inexact`. `pin` and the index backend rewrite the source where it lives.
- 2026-11-07 New pkg-doctor warnings (`src/deps/`, `docs/dependencies.md`): `dependency-level`, `lock-stale` (offline: `uv lock --check --offline`, `yarn install --immutable --mode=skip-build` with network off; about 0.4 s, in the normal check), `dependency-unused`, `dependency-undeclared` (TS and Python; Python maps import names to distributions from `.venv` dist-info). Exceptions in each repo's `pkg-doctor.json` under `dependencies.exceptions` (`package` glob, `rule`, optional `paths`, required `reason`); defaults pre-listed (@types/*, typescript, vite-plus, @vitest/coverage-*, pytest-*, uvicorn).
- 2026-11-07 Calibration: vibes-repo 0 hits; text-geometry 10, all fixed (pydantic declared, duplicated member dev groups dropped, unused @astrojs/check dropped); football-scans 20: 2 fixed (block-store pillow, rented-gpu pypdfium2), rest listed as exceptions with reasons (ocr-paddle mlx-vlm/paddlepaddle/joblib; rented-gpu GPU-image job imports).
- 2026-11-07 Folded in report `261107-football-scans-pkg-doctor-fix-overreach` (deleted): bare `pkg-doctor fix` applies only the shown fixable errors (never baselined or off ones), `--rule`/`--all` for warnings like tests-layout, `--dry-run`, and `uv lock` after a uv registration. `uv-root-dependency` no longer fires on a virtual root; registration no longer writes a root `[project]` into one.
- 2026-11-07 First customer, tecmo span-models, done: rig-core's source was already in `packages/span-models/pyproject.toml` (tecmo 4adc44fb); the root `[project]` 212b61a4 added (listed only six members, broke `uv sync --extra identity-nlp`) removed by hand, `uv lock`, `uv sync --locked --inexact --extra identity-nlp`, tecmo `yarn check` green, committed and pushed. Open follow-up: tecmo now shows ~100 new dependency warnings (incl. root `@openai/codex-sdk`, `playwright-core` at the wrong level) for its tracks to calibrate; no new ticket.
- 2026-11-07 transitive links and mixed build backends moved to [261107-standards-transitive-links-and-backends](../closed/261107-standards-transitive-links-and-backends.md).
