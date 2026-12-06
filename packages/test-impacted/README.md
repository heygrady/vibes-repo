# test-impacted

Pick the Python tests a change reaches: pytest-impacted over a uv workspace. The Python twin of
`vp test run --changed`.

```sh
uv run test-impacted run                    # the uncommitted work (the commit hooks)
uv run test-impacted run --base HEAD^1      # since the base's fork point (CI on a PR)
uv run test-impacted impacted --base origin/main [--json]   # just the list
```

## What's here

- `test-impacted run [--base REF] [-- PYTEST ARGS]`: pytest on the files the change reaches;
  every test when a manifest, the lockfile or the Python pin changed beyond a version line, or
  there is no history to measure from; none reached is a pass.
- `test-impacted impacted [--base REF] [--json]`: the same list, one path per line.
- `vibes_test_impacted.select.select(root, base=None)`: the `Selection` (`full`, `reason`, `tests`).
- `vibes_test_impacted.package_init.PackageInit`: the pytest-impacted extension (entry point
  `pytest_impacted.strategies`) that adds the edge from a package to its modules, since importing
  one runs the package's `__init__.py`.

How it selects and what it cannot see: [docs/selection.md](docs/selection.md). The command line:
[docs/run.md](docs/run.md).

## Using it in a repo

A Python package, consumed as a git source pinned to its `test-impacted@<version>` tag in
[heygrady/vibes-repo](https://github.com/heygrady/vibes-repo), as root tooling: a dev dependency
of the workspace root, so its `impacted-tests` and the extension land in the same environment as
pytest. Python 3.11 or newer. One command writes both lines (cross-repo skill):

```sh
yarn repo-doctor pin vibes-test-impacted   # finds ~/projects/vibes-repo, pins its newest tag
```

```toml
[dependency-groups]
dev = ["pytest>=8", "vibes-test-impacted"]   # not [project].dependencies: dependency-level wants tooling here

[tool.uv.sources]
vibes-test-impacted = { git = "https://github.com/heygrady/vibes-repo.git", tag = "test-impacted@<version>", subdirectory = "packages/test-impacted" }
```

Then the root scripts (toolchain skill, `references/commands.md`):

```json
"test:changed": "yarn test:ts --changed && yarn test:py:changed",
"test:py:changed": "uv run test-impacted run"
```

The commit hooks run `test:changed` when it exists; CI runs `yarn test:py:changed --base HEAD^1`
on a PR. Files a test reads by path go in `impacted_map` in the root's pytest settings.

**CI needs a token for git:** vibes-repo is private, so `uv sync` in CI fetches this package only
with a repo secret `VIBES_REPO_GIT_TOKEN` (a fine-grained token, Contents: read on
heygrady/vibes-repo and on any other host repo the repo pins from) and this step before the
install (`repo-doctor check` warns `git-token` without it; gh-repo skill for the secret):

```yaml
- name: Private git access for uv
  run: git config --global url."https://x-access-token:${VIBES_REPO_GIT_TOKEN}@github.com/heygrady/".insteadOf "https://github.com/heygrady/"
  env:
    VIBES_REPO_GIT_TOKEN: ${{ secrets.VIBES_REPO_GIT_TOKEN }}
```

## Troubleshooting

- **`test-impacted` missing or the extension failing to load after a workspace of the same kind
  was removed** (stock-vibes' own `stock-vibes-test-impacted`, which had the same `test-impacted`
  script and `package_init` entry point): `uv sync --inexact` leaves the old distribution
  installed, and its entry point names a module that is gone, or removing it later deletes the
  shared script. `uv sync` (exact) drops it; then `uv sync --reinstall-package
  vibes-test-impacted` puts the script back.
