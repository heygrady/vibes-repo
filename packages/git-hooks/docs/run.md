# Running vibes-hooks

`vibes-hooks install [--runner yarn|node] | pre-commit | post-commit | pre-push | commit-msg <file>`, run from anywhere inside
the repo (the commands find the top of the work tree). The hook scripts call
`yarn vibes-hooks <hook>`, or with `--runner node` this package's `cli.ts` through Node by path
(a repo without Yarn; [git-hooks.md](git-hooks.md), install); people run only `install`. `--help` and `--version` work as usual (cli-feature skill).

- **stderr, always:** one `vibes-hooks: <line>` per message, which git shows beside the commit
  (`src/say.ts`). stdout stays empty.
- **Exit codes:** 0, including when a gate is red (red work is committed and reported); 1 when
  `pre-commit` has `"block": true` and a gate failed, `commit-msg` (opted in) refused the
  message (or the repo's own linter's status), `pre-push` refused a protected branch, or a
  command failed (not in a git repo); 2
  usage: no command, an unknown command or flag, an extra argument, a runner other than `yarn`
  or `node`.

**Startup** is the cost of every commit, so the entry loads only the command that runs (lazy
routes; `@heygrady/publish` loads only for the changeset pass and the opted-in commit-msg check). Measured 2026-11-06, Node 24.11,
a repo with nothing to do: `post-commit` 91 ms before the gunshi entry, 85 ms after; the usage path
66 ms to 50 ms; bare `node` is 17 ms, `yarn` adds about 230 ms.

Tests: `tests/cli.test.ts` drives `main(argv)` for help, version and usage, and runs `install` as
a program in a temp repo.
