# publish

Versions from git history (`vibes-publish`): each package's conventional commits since its
`<folder>@<version>` tag, plus hand-written overrides in `.changeset/`; the version step and the
release step. The `publish` skill runs them. Not a changesets integration
([ADR 0003](../../docs/decisions/0003-versions-from-git-history.md)).

```sh
yarn link --private ~/projects/vibes-repo/packages/publish   # plus "@heygrady/publish": "*"
# opt in: vibes.json publish.strategy tags or registry
yarn vibes-publish status        # next versions, read only (--markdown for a PR)
yarn vibes-publish version       # versions, CHANGELOGs, chore(version) commit + tag per package
yarn vibes-publish release       # local, github (with an upstream), web host: each run or no-op,
                                 # each ending with the declared brands' steps
yarn vibes-publish ci            # GitHub mode, the release workflow on main: tag and publish
                                 # what a merged PR versioned (no version PR)
```

- [docs/policy.md](docs/policy.md): commit type to bump, 0.x, first version, the one parser.
- [docs/history.md](docs/history.md): the opt-in, the commits, overrides, the switch.
- [docs/version.md](docs/version.md): the version step, CHANGELOG, safety on the hot branch.
- [docs/release.md](docs/release.md): the release step, the brands' steps and GitHub mode.
- [docs/ci.md](docs/ci.md): the release on `main` in GitHub mode: tags on the merge commit, publish, Releases.

Runtime dependencies: gunshi for the command line ([docs/run.md](docs/run.md)), vibes-config and
repo-doctor; it reads `package.json` and `pyproject.toml` itself, so it links into any repo.
