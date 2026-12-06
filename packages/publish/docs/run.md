# Running vibes-publish

`vibes-publish <command>`, from anywhere inside the repo (commands find the top of the work tree).
`--help` lists the commands, `<command> --help` their flags, `--version` prints the package
version (cli-feature skill). The `publish` skill says when to run which.

| Command                              | What it does                                                    |
| ------------------------------------ | --------------------------------------------------------------- |
| `status [--markdown]`                | what the version step would do; read only. Warnings (old changesets layout, loose old headers) on stderr; `--markdown` for a PR body or CI job summary |
| `changeset`                          | the old name of `status` (kept changesets are gone, [history.md](history.md)); says so on stderr |
| `version [--dry-run] [--no-commit] [--no-tag]` | version from git history ([version.md](version.md)); `--dry-run` is `status`. Refuses before writing anything on a shared folder name or an existing tag, naming each |
| `release [--push \| --no-push]`      | the stages: local, github (with an upstream), web host (CI deploys), each run or no-op ([release.md](release.md)) |
| `ci [--dry-run]`                     | the release workflow's step on `main`, GitHub mode: tag (on the merge commit) and publish what a merged PR versioned, close a version PR left open from before ([ci.md](ci.md)); `--dry-run` says what it would do |

- **stdout:** one line per thing done or planned. **stderr:** `vibes-publish: <why>`.
- **Exit codes:** 0 done, 1 a failure (not in a git repo, a dirty tree, a failed destination),
  2 usage: no command, an unknown command or flag, an
  extra argument.

Tests: `tests/cli.test.ts` (in-process for help, version and usage; `status` spawned in a temp
repo and outside any repo).
