# The repo rules (`src/check.ts`, `src/rules/`, `src/deps/`; `repo-doctor check`)

What holds for the repo as a whole, below any one package: every workspace folder has one
manifest and a unique name, Yarn and uv register it, a TS workspace depends on its siblings as
`workspace:*`, links to other repos are in view, `vibes.json` is valid, the push guard is
installed, `.yarnrc.yml` routes and preapproves our scope, root dependencies sit at the right
level and the locks are current. The rule ids are `REPO_RULES` (`src/finding.ts`); pkg-doctor's
README table lists them with the package layer's, each with its layer, severity and fix.

- **`checkRepo(root, { locks, run, dirs })`** returns the findings, in this order: manifests,
  folder names, registration, membership (`node-internal-dep`, `python-virtual`), links,
  `vibes.json`, hooks, `.yarnrc.yml`, the dependency exceptions' shape (`config`), level, locks.
  `locks: false` skips the lock checks (for a caller that only edits manifests); `run` is the
  injectable runner they use.
- **`fixRepo(root, findings)`** applies the repo fixes among the findings it is handed: uv
  registration (member, root dependency and source as one; a member whose pyproject is gone is
  dropped), `workspace:*` for internal dependencies (nothing else in the manifest changes), and
  the scope in `.yarnrc.yml`. Which findings to fix is the caller's choice.
- **`repo-doctor check`** prints them strict: no `off` entries and no baseline, which live in
  `pkg-doctor.json` and are the umbrella's. A fix hint names `pkg-doctor fix`, where the fixes run.
- **`pkg-doctor check`, `fix` and `baseline`** call these and merge the package layer's findings
  after them: one list, one output format (`formatFindings`), one baseline file.

The dependency exceptions (`pkg-doctor.json` `dependencies.exceptions`) are read here, since
`dependency-level` honours them; pkg-doctor's orphan rules read them through the same function.

## Design goals (the tests check these)

- **The repo layer alone** (`tests/check.test.ts`): `checkRepo` reports no package-layer rule,
  `fixRepo` leaves a manifest's own shape (`type`) alone, and `repo-doctor check` exits 1 on
  errors and 0 with `repo-doctor: ok`.
- **Unchanged through the move**: pkg-doctor's golden test (`tests/golden.test.ts` there) holds
  the merged findings to the ones before it, message for message.
- One test file per rule family in `tests/rules/` and `tests/deps/`, on temp repos; the lock
  checks use a fake runner, once real uv.
