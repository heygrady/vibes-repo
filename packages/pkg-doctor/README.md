# pkg-doctor

Workspace policy for Yarn + uv hybrid monorepos, in the spirit of manypkg: every folder under
`apps/`, `packages/` and `tools/` is one node or one Python workspace, registered where its tool
looks, laid out the same way. The `package-doctor` and `package-create` skills say how to use it.

```sh
pkg-doctor [check] [<dir>...]   # findings for the repo, or only those folders; exit 1 on errors
pkg-doctor fix [<dir>...]       # apply what the shown errors need (then uv lock), list what is left
pkg-doctor fix --dry-run        # what it would fix; changes nothing
pkg-doctor fix --rule uv-member # only that rule (repeatable; any uv-* is the whole uv registration)
pkg-doctor fix --all            # also the fixable warnings (tests-layout moves files: a repo job)
pkg-doctor baseline --init      # a legacy repo: record today's debt once; then only new work fails
pkg-doctor new py tools/x -d "what it owns"   # a new workspace, named and built like its siblings
pkg-doctor new ts packages/y -d "what it owns"
pkg-doctor new ts-cli tools/z -d "what it does"   # a CLI tool (gunshi; py-cli: cyclopts)
pkg-doctor new ts packages/y -d "..." --dry-run   # the files it would write; writes nothing
pkg-doctor new --list           # the kinds it can make (ts, py, ts-cli, py-cli, py-model-package, py-store) and what each gets
pkg-doctor fix --rule kind      # record each workspace's kind where the evidence names one
pkg-doctor skills --add repo-create # .agents/skills links into the skills package: core, plus optional ones
```

Skills packages: [docs/skills.md](docs/skills.md). Brands (kinds, rules and release steps from
another repo, declared in `vibes.json` `"brands"`): [docs/brands.md](docs/brands.md).
`gh`, `new-repo`, `link`, `pin`, `unlink`, `links`, `rename` and `storage` moved to repo-doctor
(`yarn repo-doctor <command>`; its README); pkg-doctor no longer routes them.

`check`, `fix` and `baseline` are the umbrella over both layers: the rules tagged `repo` below run
in repo-doctor (`checkRepo`, `fixRepo`; `repo-doctor check` runs them alone), the `package` ones
here, and the findings merge into one list and one baseline.

| Rule                 | Layer   | Severity | Fixable | What                                                              |
| -------------------- | ------- | -------- | ------- | ----------------------------------------------------------------- |
| `manifest`           | repo    | error    | no      | no manifest, or `pyproject.toml` beside `package.json` or `deno.json` |
| `folder-name`        | repo    | error    | no      | a workspace folder name used twice across apps/, packages/ and tools/ (the folder is the tag `<folder>@<version>` and the commit scope; rename, a repo job) |
| `yarn-workspace`     | repo    | error    | no      | not covered by the root `workspaces` globs                        |
| `uv-member`          | repo    | error    | yes     | missing from (or stale in) `[tool.uv.workspace].members`          |
| `uv-root-dependency` | repo    | error    | yes     | not a root dependency, so `uv sync` skips it (only a root with a `[project]`: a virtual root syncs every member) |
| `uv-source`          | repo    | error    | yes     | no `{ workspace = true }` in `[tool.uv.sources]`                  |
| `node-name`          | package | error    | no      | `package.json` has no `name`                                      |
| `node-esm`           | package | error    | yes     | `package.json` without `"type": "module"`                         |
| `node-internal-dep`  | repo    | error    | yes     | a dependency on another workspace not written `workspace:*`       |
| `python-layout`      | package | warning  | no      | no `src/<module>/__init__.py`                                     |
| `python-build`       | package | error    | no      | no `[build-system]` and not `[tool.uv] package = false`           |
| `python-virtual`     | repo    | warning  | no      | a virtual member: fine for scripts, not for a package             |
| `python-requires`    | package | warning  | no      | no `requires-python`, or one with an upper cap (`<3.14`) |
| `python-name`        | package | warning  | no      | `pyproject.toml` has no `[project]` name                          |
| `node-exports`       | package | warning  | no      | `exports "."` is not `./src/index.ts` (packages and tools)        |
| `node-entry`         | package | warning  | no      | no `src/index.ts` (packages and tools)                            |
| `bin-entry`          | package | error    | no      | a TS bin (`package.json` `bin`) that another `src/` file imports: the build moves its `import.meta.main` guard into a shared chunk and the published bin prints nothing; keep the bin thin, `main` in `src/main.ts` |
| `deno-only`          | package | warning  | no      | `deno.json` with no `package.json`: migrate; Deno is a per-package exception |
| `tests-layout`       | package | warning  | yes     | test files outside `tests/` (in `test/`, `__tests__/` or `src/`); fix moves them, mirroring `src/`, and rewrites relative TS imports |
| `tests`, `readme`    | package | warning  | no      | no `tests/`, no `README.md`                                       |
| `slow-script`        | package | warning  | no      | `*.slow.test.ts` under `tests/` and no `test:slow` script: they never run (test-doctor skill) |
| `e2e-script`         | package | warning  | no      | tests in `e2e/` and no `test:e2e` script: they never run          |
| `docs`               | package | warning  | no      | no `docs/` (mirrors `src/`, the spec the tests check)             |
| `skills-catalog`     | package | warning  | no      | a skills package (`"vibes": { "kind": "skills" }`): a skill folder its README catalog does not list, a row with no folder, or a folder with no `SKILL.md`. A skills package is content: the TS rules (ESM, exports, entry, tests, docs, build) do not apply to it |
| `kind`               | package | warning  | yes     | the manifest records no package kind (`package.json` `"vibes": { "kind": ... }`, pyproject `[tool.vibes] kind`), records one the repo does not know (neither a base kind nor a declared brand's; the warning names the declared brands), or records it in the other language's manifest; fixable when the evidence names exactly one kind (see Kinds below) |
| `dependency-level`   | repo    | warning  | no      | a root dependency or source (not a member) that one member uses, or none ([docs/dependencies.md](docs/dependencies.md)) |
| `lock-stale`         | repo    | warning  | no      | `uv.lock` or `yarn.lock` out of date with the manifests (checked offline, under a second) |
| `python-source-build` | repo | warning | no | a locked package with prebuilt wheels for other Pythons and none for the repo's: every install compiles it |
| `dependency-unused`  | package | warning  | no      | declared, but nothing in the workspace imports it, runs its bin or names it in a config |
| `dependency-undeclared` | package | warning | no     | imported, but not declared (tests and configs may lean on the root's dev tooling) |
| `publish`            | package | warning  | no      | only when `vibes.json` `publish.strategy` is `registry`: a TS workspace outside `apps/` with `"private": true`, no `publishConfig` or no `build` script, or an app without `"private": true` (publish skill, `references/contract.md`; Python members are released by tag) |
| `yarn-github-scope`  | repo    | error    | yes     | a repo that takes an `@heygrady` package from the registry without `npmScopes.heygrady` in `.yarnrc.yml` (Yarn would look on npmjs); the fix also exempts the scope from the age gate; [rules.md](docs/rules.md) |
| `age-gate`           | repo    | both     | yes     | `.yarnrc.yml` against the 7-day age gate (supply-chain attacks): a scope routed to its own registry in `npmScopes` and not in `npmPreapprovedPackages` (error: ours would be "quarantined"); no `npmMinimalAgeGate` of 7 days or more (warning, fixable; `vibes.json` `ageGate.disabled` opts out); `.github/dependabot.yml`'s npm `cooldown` shorter or missing a routed scope (warning); Yarn before 4.10 (warning alone: `fix` writes nothing); [rules.md](docs/rules.md) |
| `cross-repo-link`    | repo    | warning  | no      | a package linked from another repo; `repo-doctor pin <name>` once its host publishes (repo-doctor `docs/links.md`) |
| `repo-doctor-missing` | repo  | warning  | yes     | the root declares `@heygrady/pkg-doctor` but not `@heygrady/repo-doctor`, so `yarn repo-doctor` does not run; fixable when the matching range (the one the installed pkg-doctor depends on) or, for a linked pkg-doctor, the checkout beside it is known; vibes-repo, its host, is exempt (repo-doctor `docs/check.md`) |
| `skill-link` | repo | warning | no | a `.agents/skills/<name>` symlink that is an absolute path (dangles on any other machine and in CI) or points at nothing; the message says the fix: `yarn add -D @heygrady/vibes-repo-skills` once, then `yarn pkg-doctor skills` (repo-doctor `docs/skills.md`) |
| `commit-size`        | repo    | error    | no      | a tracked file over the limit (1 MB; `vibes.json` `committed.maxMB`) that no exemption covers (lockfiles, `.yarn/releases`, `committed.exempt`); history keeps the bytes, so it fails (repo-doctor `docs/check.md`) |
| `devnotes-content`   | repo    | error    | no      | a tracked image, PDF or other binary under `.devnotes/` (toolchain skill, `references/storage.md`) |
| `devnotes-layout`    | repo    | warning  | no      | a tracked top-level `.devnotes/` entry outside the layout (work-loop skill, `references/devnotes.md`) |
| `vibes-config`       | repo    | both     | no      | the root `vibes.json`: missing or off its schema (error), a cross-check (warning: an app or model folder, a registry destination with no script), or a `pin` left in `pkg-doctor.json` (error) ([docs/vibes-config.md](docs/vibes-config.md)) |
| `vibes-home`         | repo    | error    | no      | `vibes.json` copies a key with a natural home (package.json, pyproject, tsconfig, Slurm...); a `docs` pointer that resolves to nothing is a warning |
| `hooks`              | repo    | warning  | no      | no `.githooks/pre-push` (`yarn vibes-hooks install`), or `core.hooksPath` naming another folder so the hooks do not run (an absolute path to this checkout's `.githooks` is fine) |
| `changesets`         | repo    | warning  | no      | what is left of the changesets layout (vibes-repo ADR 0003): `.changeset/config.json` (the opt-in is `vibes.json` `publish.strategy`), `.changeset/python/`, kept changesets from the old post-commit hook, a `vibes-hooks.json` `commitMsg` that is not `true` |
| `ci-workflow`        | repo    | warning  | no      | `.github/workflows/ci.yml` off the shared shape: no build step when the root `package.json` has `build`; when `vibes.json` `publish.strategy` versions, no `yarn vibes-publish status --markdown >> "$GITHUB_STEP_SUMMARY"` step or no `fetch-depth: 0` on the checkout (keys `build`, `summary`, `fetch-depth`); a `release.yml` that runs `vibes-publish ci` and still mints the old release App's token (`actions/create-github-app-token`) or lacks `contents: write` for `GITHUB_TOKEN` (key `app-token`); lean CI ([ADR 0004](../../docs/decisions/0004-lean-ci-one-release-run.md)): a `ci.yml` that runs on a push (key `pr-only`) or has no `timeout-minutes` (`timeout`), a `release.yml` that runs `vibes-publish ci` on every push to `main` instead of only on a `CHANGELOG.md` change (`release-paths`) or whose `setup-uv` caches (`uv-cache`), a repo with Python tests in a uv workspace whose `ci.yml` runs every one on a PR instead of `test:py:changed` (`py-changed`); a uv git source on GitHub with no `insteadOf` token step before `uv sync` (`git-token`) |
| `brand`              | repo    | error    | no      | a brand `vibes.json` declares (`"brands"`) that is not installed, does not load, is not a brand, is built for a newer brand API, or declares a kind badly ([docs/brands.md](docs/brands.md)) |
| `config`             | repo    | both     | no      | `pkg-doctor.json` itself: an `off` entry or baseline that is malformed, or a baseline over its ceiling ([docs/loose-mode.md](docs/loose-mode.md)) |

Layer is the layer that owns the rule ([src/layers.ts](src/layers.ts), where every rule id is
registered; a finding with an unregistered id fails the type check): `repo` for the workspace
as a whole, `package` for one workspace's own shape. The repo rules are moving to repo-doctor.
A brand's rules are a third layer, `brand`, reported as `<brand>/<rule>` on the workspaces of
the kinds they are keyed to; `off` entries and the baseline take them like any rule
([docs/brands.md](docs/brands.md)).

A workspace is TS or Python: `package.json` or `pyproject.toml`. A `deno.json` beside a
`package.json` is that package's Deno exception (it needs WebGPU or another web API Node lacks;
its `test` script runs `deno test`). A `deno.json` alone is a legacy Deno member: it is still
read and checked (tests, README, docs; `*_test.ts` beside the code, which `fix` leaves), and
`deno-only` warns it to migrate. Once it gains a `package.json`, its `*_test.ts` still count in
`tests-layout` (and `fix` still leaves them). No root `deno.json` is expected.

**Legacy repos:** `pkg-doctor.json` takes `off` entries (rule, `paths` or `kind`, `reason`,
`ticket`; `fix` leaves a rule that is off alone) and a baseline that only shrinks
(`pkg-doctor.baseline.json`), the same shape as code-rules ([docs/loose-mode.md](docs/loose-mode.md)).
Without either it is strict mode.

Ownership-map rows and import boundaries are code-rules' job. New names copy the prefix the
repo's other workspaces put before their folder name; a new Python package copies a sibling's
build backend and the root's `requires-python`.

`new` generates its skeleton in code rather than copying template folders: copying a real
workspace would mean renaming identifiers inside arbitrary code, and a skeleton named like its
siblings is all a new package needs. Whole new repos start from vibes-repo-example instead
(repo-doctor's `new-repo`; the `repo-create` skill), whose example
workspaces show a filled-in package of each kind.

Every workspace records its package kind in its manifest, so rules key on it instead of
guessing: `new` writes it, `fix --rule kind` infers it ([docs/kinds.md](docs/kinds.md)).

## Layout

- `src/check.ts`: repo-doctor's `checkRepo`, then the package rules in `src/rules/` (`python`,
  `node`, `deno`, `publish`, `skills`, `kind`) and the orphans in `src/deps/`; `src/layers.ts` tags every
  rule id by layer (the package list here, `REPO_RULES` from repo-doctor); `src/loose.ts`: `off`
  and the baseline, on code-rules' primitives.
- `src/fix.ts`: the package fixes (`node-esm`, `tests-layout`, `kind`), after repo-doctor's
  `fixRepo` for the repo ones; `src/create.ts`, `src/names.ts`: `new`, with one module per kind
  in `src/templates/` (`ts`, `py`, `ts-cli`, `py-cli`, `py-model-package`, `py-store`; `context.ts`
  shared); `src/kinds/`: the kind registry, the inference `fix` uses, and `brands.ts` (the
  built-in brand and the declared brands' kinds, merged in `knownKinds(root)`);
  `src/rules/brand.ts` runs the brands' rules. The kind itself is read
  and written by repo-doctor (`WorkspaceDir.kind`, `withKind`).
- `src/cli.ts` and `src/commands/`: the command line (gunshi; [docs/run.md](docs/run.md)).
- Finding workspace folders, just enough TOML, registration, the repo rules, the `Finding` shape
  and its format, links to other repos and skill links come from `@heygrady/repo-doctor` (the
  repo layer this package builds on).
