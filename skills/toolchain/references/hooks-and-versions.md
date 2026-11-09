# Git hooks and versions

## Git hooks

Every repo on this standard runs `vibes-hooks` (`packages/git-hooks`): `yarn vibes-hooks install`
once per clone writes `.githooks/` (committed) and sets `core.hooksPath`. The policy:

- **Fast.** The gates are the root `check` and fast `test` scripts (`check` covers `fmt:check`
  and `lint`, so they are not gates of their own), run in parallel within a time budget
  (60 s), and once per working tree, so a pass of many commits checks once. The slow tier never
  runs in a hook (`test-doctor` skill, Tiers).
- **Quiet.** One line per gate: `✓ check 4.2s` and its warning counts, or `✗ check failed`, the
  error lines and the log path. The full output stays in `.git/vibes-hooks/<gate>.log`.
- **Formats for you.** Staged files are formatted, and the formatting follows the commit as
  `style(<scope>): format`. Formatting is always safe.
- **Keeps the changesets.** In a repo with `.changeset/`, a bumping commit is followed by
  `chore(<folder>): update changeset` (Versions, below).
- **Surfaces, does not block.** Red work is committed and reported; the agent committing reads
  the lines and fixes the easy things (work-loop triage). A repo can opt into blocking with
  `"block": true` in `vibes-hooks.json`. A commit-msg check is a separate opt-in that blocks:
  `"commitMsg": true` (a conventional header of at most 72 characters) or
  `{ "command": "yarn commitlint --edit" }` (the repo's own linter); `install` then writes the hook.

`VIBES_HOOKS=off git commit ...` skips the hooks for the rare commit that needs it.

## Versions

Nobody picks version numbers: conventional commits decide them, lerna-style, and changesets
holds them until the `publish` skill applies them (`packages/publish`, `vibes-publish`).

| Commit                                             | Bump                              |
| -------------------------------------------------- | --------------------------------- |
| `feat`                                             | minor                             |
| `fix`, `perf`, `revert`                            | patch                             |
| `!` or a `BREAKING CHANGE:` footer, any type       | major; **minor below 1.0.0**      |
| `docs` in a content package (`"vibes": { "kind": "skills" }`) | patch: the content is the product |
| `docs refactor test chore style build ci`          | none: nothing a consumer runs changed |

The first version from 0.0.0 is 0.1.0; 1.0.0 is chosen (a hand-written changeset), never
automatic. **Dependents bump too** (changesets' `updateInternalDependencies: patch`): Yarn
publishes a `workspace:` dependency as an exact version, so every package that depends on a
bumped one through `dependencies`, `optionalDependencies` or `peerDependencies` (not
`devDependencies`; never into a `"private": true` one), or a uv member naming it in its runtime
requirements, gets at least a patch, transitively, with `Dependency bumps: <folder> <version>`
in its CHANGELOG. A commit counts for every package folder it touches. A repo opts in with
`.changeset/config.json`; then post-commit keeps `.changeset/<folder>.md` (node) or
`.changeset/python/<folder>.md` (uv) listing that package's bumping commits since its last
version (tag `<folder>@<version>`, else the commit that set it), as a
`chore(<folder>): update changeset` follow-up commit. Detail: `packages/publish/docs/`.

