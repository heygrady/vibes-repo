# publish

Versions from conventional commits (`vibes-publish`): changesets kept up to date by the
post-commit hook, the version step and the release step. The `publish` skill runs them.

```sh
yarn link --private ~/projects/vibes-repo/packages/publish   # plus "@heygrady/publish": "*"
# opt in: .changeset/config.json (changesets' config); the git-hooks post-commit does the rest
yarn vibes-publish status        # next versions, read only
yarn vibes-publish changeset     # rewrite .changeset/ from the commits (catch-up, CI)
yarn vibes-publish version       # versions, CHANGELOGs, chore(version) commit + tag per package
yarn vibes-publish release       # local, github (with an upstream), web host: each run or no-op,
                                 # each ending with the declared brands' steps
```

- [docs/policy.md](docs/policy.md): commit type to bump, 0.x, first version.
- [docs/hook.md](docs/hook.md): the kept changeset files and the post-commit trigger.
- [docs/version.md](docs/version.md): the version step, CHANGELOG, safety on the hot branch.
- [docs/release.md](docs/release.md): the release step, the brands' steps and the GitHub-mode workflow.

One runtime dependency, gunshi, for the command line ([docs/run.md](docs/run.md)); it reads
`package.json` and `pyproject.toml` itself, so it links into any repo. Changesets compatible: node packages' files are plain changesets.
