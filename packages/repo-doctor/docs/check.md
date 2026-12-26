# The repo rules (`src/check.ts`, `src/rules/`, `src/deps/`; `repo-doctor check`)

What holds for the repo as a whole, below any one package: every workspace folder has one
manifest and a unique name, Yarn and uv register it, a TS workspace depends on its siblings as
`workspace:*`, links to other repos are in view, `vibes.json` is valid, the push guard is
installed, `.yarnrc.yml` routes our scope and sets the age gate, only what may be committed is,
root dependencies sit at the right level and the locks are current. The rule ids are `REPO_RULES` (`src/finding.ts`); pkg-doctor's
README table lists them with the package layer's, each with its layer, severity and fix.

- **`checkRepo(root, { locks, run, dirs })`** returns the findings, in this order: manifests,
  folder names, registration, membership (`node-internal-dep`, `python-virtual`), links,
  repo-doctor as a root dependency, `vibes.json`, its declared brands (`brand`), hooks, `.yarnrc.yml` (scope, age gate), what may be committed, the dependency
  exceptions' shape (`config`), level, locks. `locks: false` skips the lock checks (for a caller that only edits manifests); `run` is the
  injectable runner they use.
- **`fixRepo(root, findings)`** applies the repo fixes among the findings it is handed: uv
  registration (member, root dependency and source as one; a member whose pyproject is gone is
  dropped), `workspace:*` for internal dependencies (nothing else in the manifest changes), the
  scope in `.yarnrc.yml`, the age gate's exemptions and gate (each by its finding's key), and
  repo-doctor as a root dependency. Which findings to fix is the caller's choice.
- **`repo-doctor check`** prints them strict: no `off` entries and no baseline, which live in
  `pkg-doctor.json` and are the umbrella's. A fix hint names `pkg-doctor fix`, where the fixes run.
- **`pkg-doctor check`, `fix` and `baseline`** call these and merge the package layer's findings
  after them: one list, one output format (`formatFindings`), one baseline file.

**`ci-workflow`** (warning; `src/rules/ci-workflow.ts`): the workflows stay lean
([ADR 0004](../../../docs/decisions/0004-lean-ci-one-release-run.md); toolchain skill,
`references/ci.md`, Lean CI). Keys: `pr-only` (`ci.yml` runs on a push), `timeout` (no
`timeout-minutes`), `release-paths` (a `release.yml` that runs `vibes-publish ci` without a
`paths` filter on `CHANGELOG.md`), `uv-cache` (its `setup-uv` saves a cache), `py-changed` (a
repo with a uv workspace and Python tests in a member's `tests/` whose `ci.yml` never runs
`test:py:changed`, so a PR runs every Python test; a uv workspace with no tests has nothing to
narrow), `git-token` (a uv git source on `https://github.com/` and a `ci.yml` that runs `uv sync`
with no `insteadOf` step giving git the `VIBES_REPO_GIT_TOKEN` secret: every repo on the standard
is private), besides `build`,
`summary`, `fetch-depth` and `app-token` (pkg-doctor's README table).

**`repo-doctor-missing`** (warning; `src/rules/repo-doctor-dep.ts`): the root declares
`@heygrady/pkg-doctor` but not `@heygrady/repo-doctor`. Yarn exposes only direct dependencies'
bins, so `yarn repo-doctor <command>` does not run, and pkg-doctor's aliases for the moved
commands go in a later release. The fix matches how pkg-doctor is declared: a range gets the
version the installed pkg-doctor depends on (its published manifest in `node_modules`), with
pkg-doctor's prefix (`^`, `~` or none); a linked pkg-doctor (a `portal:` resolution) gets the
repo-doctor checkout beside it, as `repo-doctor link` writes it (`"*"` and the portal). With
neither known (pkg-doctor not installed, a spec like `workspace:` or `latest`, no checkout
beside it) it warns only. The repo that hosts repo-doctor as a workspace (vibes-repo) is exempt.

**`brand`** (error; `src/brands/`): each brand `vibes.json` `"brands"` declares is loaded as an
installed package from the root (`loadBrands`). One not installed (`missing`), that throws while
loading (`broken`), is not a brand (`invalid`) or is built for a newer brand API than `BRAND_API`
(`api`) is an error, keyed `<case> <package>`: a declared brand is relied on, and skipping it
would be a silent skip. The interface and the brand-author contract: pkg-doctor `docs/brands.md`.

**`age-gate`** (`src/rules/age-gate.ts` over `src/age-gate/`; toolchain skill,
`references/sharing.md`, The age gate): the policy is `AGE_GATE` (`policy.ts`: 7 days, the Yarn
4.10 and npm 11.10 floors). Ours is what we route (`scopes.ts`): every `npmScopes` entry with an
`npmRegistryServer`, never a named scope. A repo without `.yarnrc.yml` is not a Yarn repo and
has no findings. Otherwise, by key: `exempt` (error, fixable) a routed scope's `@scope/*` missing
from `npmPreapprovedPackages`; `gate` (warning, fixable) `npmMinimalAgeGate` unset, unreadable or
under 7 days (`fix` writes `7d`); `dependabot` (warning) an npm entry of `.github/dependabot.yml`
with no `cooldown`, `default-days` under 7, or an `exclude` missing a routed scope (read by line,
`dependabot.ts`). `vibes.json` `ageGate.disabled` drops `gate` and `dependabot`, never `exempt`:
an opted-out repo still installs our fresh versions. **The floor:** the Yarn the repo runs is read
from `yarnPath` (`yarn-4.18.1.cjs`), else `packageManager`; below 4.10, which refuses both keys,
the only finding is `yarn` (warning, not fixable) and `fixRepoGate` writes nothing. An unknown
version counts as new enough (the standard pins 4.18). Why the severities: a missing exemption
breaks an install of ours, so it fails; a missing gate is a default not yet taken, so it warns
until `fix --rule age-gate`.

**What may be committed** (`src/rules/committed.ts`): the toolchain skill's
`references/storage.md` as written, over the tracked files only (`git ls-files`), so an ignored or
untracked file never counts and a folder outside git has no findings. CI catches what a skipped
commit hook missed.

- **`python-source-build`** (warning, `src/deps/wheels.ts`): a locked package that has prebuilt wheels
  for other Pythons on a platform (this kind of Mac, or Linux x86-64) and none for `.python-version`, so
  every fresh install compiles it. Read from `uv.lock` alone. Quiet for a package that never has wheels for
  that platform (pure Python, Windows only), for one with no source archive, and where a `py3-none` or
  `abi3` wheel fits. DuckDB on a new Python once took 22 minutes of every CI run, and nothing said so.
- **`commit-size`** (error): a tracked file over the limit, 1 MB (MiB) by default, that no
  exemption covers. Lockfiles (`yarn.lock`, `uv.lock`, `package-lock.json`, `pnpm-lock.yaml`,
  `bun.lock`, `Cargo.lock`, `poetry.lock`, anywhere) and `.yarn/releases/` are always exempt.
  `vibes.json` `{ "committed": { "maxMB": 2, "exempt": ["packages/x/tests/fixtures/**"] } }`
  raises the limit or adds globs (`*` in a folder, `**` across, a folder covers its contents);
  name the reason in the repo's docs. Symlinks and submodules are not sized.
- **`devnotes-content`** (error): an image or PDF (by extension) or any other binary (a NUL byte
  in the first 8000 bytes, git's own test: parquet, npy, zip, sqlite...) under `.devnotes/`.
  Small text receipts (JSON, CSV, a script) are allowed; a big one is `commit-size`'s.
- **`devnotes-layout`** (warning): a top-level `.devnotes/` entry outside the work-loop layout
  (`references/devnotes.md`: `README.md`, `board.md`, `roadmap`, `tracks`, `tickets`,
  `projects`, `primers`, `reports`, `notes`, `history`, `vision`, `log`), one per entry.

**Why these severities** (code-organization: fail only on what is always wrong, warn on drift).
A big file is not wrong the way a long one is: history keeps its bytes after it is removed, every
clone pays for them, and the repo has an explicit way to allow one it means (`committed.exempt`),
so an undeclared one always fails. Binaries in `.devnotes/` have no exception in the policy at
all. An off-layout entry is drift: its content is harmless where it sits, and moving it is a repo
job with an audit (`references/devnotes.md`, Moving an old layout), so it warns until then. There
is no exemption for the devnotes rules: the layout is not negotiable.

The dependency exceptions (`pkg-doctor.json` `dependencies.exceptions`) are read here, since
`dependency-level` honours them; pkg-doctor's orphan rules read them through the same function.

## Design goals (the tests check these)

- **The repo layer alone** (`tests/check.test.ts`): `checkRepo` reports no package-layer rule,
  `fixRepo` leaves a manifest's own shape (`type`) alone, and `repo-doctor check` exits 1 on
  errors and 0 with `repo-doctor: ok`.
- **Unchanged through the move**: pkg-doctor's golden test (`tests/golden.test.ts` there) holds
  the merged findings to the ones before it, message for message.
- **`repo-doctor-missing`** (`tests/rules/repo-doctor-dep.test.ts`): silent without pkg-doctor,
  with repo-doctor declared, and in the host; fixable only when the matching range or checkout
  is known, and the fix leaves the rule silent.
- **What may be committed** (`tests/rules/committed.test.ts`, real git in a temp repo): a
  tracked file over the limit fails; a lockfile and a `committed.exempt` glob do not; a raised
  `maxMB` lifts it; an ignored file over the limit is never read; an image and a binary under
  `.devnotes/` fail, a small JSON receipt does not; an off-layout entry warns once.
- One test file per rule family in `tests/rules/` and `tests/deps/`, on temp repos; the lock
  checks use a fake runner, once real uv.
