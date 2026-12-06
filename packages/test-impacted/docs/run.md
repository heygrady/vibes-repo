# Running test-impacted

`uv run test-impacted <command> [options]`. `--help` lists the commands, `<command> --help` the
options, `--version` prints the package version.

- `run [--base REF] [--root DIR] [-- PYTEST ARGS]`: runs pytest (the environment's own, from the
  repo root, with the repo's pytest settings) on the test files the change reaches. Exit code:
  pytest's; 0 when nothing is reached, and 0 when pytest collects nothing from the reached files
  (pytest's 5: their tests are all deselected by the repo's markers, such as `-m "not slow"`).
- `impacted [--base REF] [--root DIR] [--json]`: prints the reached test files, one per line, or
  `{"full": bool, "reason": str, "tests": [...]}`. A full run prints its reason on stderr.

`--base REF` measures the change since the fork point of REF and HEAD (committed changes only:
CI passes `HEAD^1`, the merge commit's base). Without it, the uncommitted work: the working tree
against HEAD, staged or not, untracked files included, as `vp test run --changed` with no ref.
`--root` defaults to the git top level.

Results go to stdout, messages to stderr. Exit codes: 0 ok, 1 failure, 2 usage (an unknown
command or flag, a bad or missing value).
