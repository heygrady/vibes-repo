# git-hooks

Fast, quiet commit hooks for the hot branch (`vibes-hooks`). How it works:
[docs/git-hooks.md](docs/git-hooks.md); the command line, exit codes and startup time:
[docs/run.md](docs/run.md).

```sh
yarn link --private ~/projects/vibes-repo/packages/git-hooks   # plus "@heygrady/git-hooks": "*"
yarn vibes-hooks install      # writes .githooks/, sets core.hooksPath; commit .githooks/
node ~/projects/vibes-repo/packages/git-hooks/src/cli.ts install --runner node   # a repo without Yarn
```

On every commit, in a few seconds and a few lines:

- **pre-commit:** formats the staged files (working tree only), then runs the repo's `check` and
  the tests the uncommitted work reaches (`test:changed`; `test` without it) in parallel within a
  time budget, and prints one line per gate: warning
  counts when green; when red, the failing tests by name, the error lines and the log path. Never blocks unless
  `vibes-hooks.json` says `"block": true`.
- **post-commit:** commits what pre-commit formatted as `style(<scope>): format`; nothing else
  (versions come from git history, no changeset commits: ADR 0003).
- **commit-msg:** on by default; blocks a header that is not strict Conventional Commits (subject starts lowercase) or whose scope the repo does not
  have (workspace folders, skills, changesets, `repo`, `devnotes`, ...; `commitMsg.scopes.extra` adds,
  `commitMsg.scopes: false` turns the scope check off).

`VIBES_HOOKS=off git commit ...` skips both.
