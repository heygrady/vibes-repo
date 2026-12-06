# Git hooks and versions

## Git hooks

Every repo on this standard runs `vibes-hooks` (`packages/git-hooks`): `yarn vibes-hooks install`
once per clone writes `.githooks/` (committed) and sets `core.hooksPath`. The policy:

- **Fast.** The gates are the root `check` and the fast tier cut to what the uncommitted work
  reaches (`test:changed`; `test` in a repo without it; [commands.md](commands.md)): `check`
  covers `fmt:check` and `lint`, so they are not gates of their own. They run in parallel within a
  time budget (60 s), and once per working tree, so a pass of many commits checks once. A change
  the tools cannot scope (a lockfile, a config, no history) runs every test. The slow tier never
  runs in a hook (`test-doctor` skill, Tiers), and the whole fast tier runs in the ceremony's gate.
- **Quiet.** One line per gate: `✓ check 4.2s` and its warning counts, or `✗ check failed`, the
  error lines and the log path. The full output stays in `.git/vibes-hooks/<gate>.log`.
- **Formats for you.** Staged files are formatted, and the formatting follows the commit as
  `style(<scope>): format`. Formatting is always safe.
- **Surfaces, does not block.** Red work is committed and reported; the agent committing reads
  the lines and fixes the easy things (work-loop triage). A repo can opt into blocking with
  `"block": true` in `vibes-hooks.json`.
- **The commit-msg check blocks, on by default** (`"commitMsg": true`; `false` turns it off):
  one strict Conventional Commits 1.0 parser, shared with `vibes-publish` and `vibes-flow commit`.
  A known lowercase type (`feat fix refactor perf test docs style build chore ci revert`), an
  optional scope without spaces, an optional `!`, a colon and one space, a header of at most 100
  characters, a blank line before any body. `Merge ...`, `Revert "..."` and `fixup!`, `squash!`,
  `amend!` pass. A `{ "command": ... }` still runs a repo's own linter, but repo-doctor warns:
  use `true`. A misparsed commit silently loses its bump, which is why it blocks.
- **The gate cache.** `vibes-flow commit --plan` runs check and the full test in the ci env class
  and records them as pre-commit's result for that tree (a full run answers the changed-only gate),
  so `--apply` does not run the gates again while the tree is unchanged (only if the plan ran every
  gate the hook names, within budget).

`VIBES_HOOKS=off git commit ...` skips the hooks for the rare commit that needs it.

## Versions

Nobody picks version numbers: conventional commits decide them, lerna-style, read from git
history since each package's `<folder>@<version>` tag whenever `vibes-publish` runs. Nothing is
kept between commits: no changeset files, no hook commits
([ADR 0003](../../../docs/decisions/0003-versions-from-git-history.md)). The `publish` skill
applies them (`packages/publish`, `vibes-publish`).

| Commit                                             | Bump                              |
| -------------------------------------------------- | --------------------------------- |
| `feat`                                             | minor                             |
| `fix`, `perf`, `revert`                            | patch                             |
| `!` or a `BREAKING CHANGE:` footer, any type       | major; **minor below 1.0.0**      |
| `docs` in a content package (`"vibes": { "kind": "skills" }`) | patch: the content is the product |
| `docs refactor test chore style build ci`          | none: nothing a consumer runs changed |

The first version from 0.0.0 is 0.1.0; 1.0.0 is chosen (a hand-written override), never
automatic. **Dependents bump too** (a patch cascade, TS and Python): Yarn
publishes a `workspace:` dependency as an exact version, so every package that depends on a
bumped one through `dependencies`, `optionalDependencies` or `peerDependencies` (not
`devDependencies`; never into a `"private": true` one), or a uv member naming it in its runtime
requirements, gets at least a patch, transitively, with `Dependency bumps: <folder> <version>`
in its CHANGELOG. A commit counts for every package folder it touches. A repo opts in with `vibes.json` `publish.strategy`
(`tags` or `registry`; `none` never versions). **Overrides** are hand-written files in the one
flat `.changeset/` folder, in the changesets file format (frontmatter `"<package name>":
major|minor|patch`, then a summary that becomes a CHANGELOG note): going to 1.0.0, forcing a bump,
a release note. The version step applies and removes them. `.changeset/config.json` is only a
fallback when there is no valid `vibes.json`; the pending plan shows in a PR body
(`vibes-publish status --markdown`). Detail: `packages/publish/docs/`.

