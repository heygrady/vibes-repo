# Publishing for other repos

This reference owns the registry mechanics, naming, visibility, Python git sources, tokens, and
no-remote behaviour for publishing packages across vibes-style repos. It exists to hold the
per-registry and per-language details behind the publishing workflow. Read
[../SKILL.md](../SKILL.md) for the main cross-repo workflow and [../../publish/SKILL.md](../../publish/SKILL.md)
for the release stages.

## TypeScript and GitHub Packages

- **The name:** GitHub Packages requires the owner's namespace for npm packages
  (`@<account or org>/<name>`), so every repo's packages share one namespace and the repo goes in
  the name: **`@heygrady/<repo>-<package>`** (e.g. `@heygrady/football-scans-corpus-units`). This
  is a vendor constraint of the registry host, not a style: a different host would change it (and
  `publishedName` in `repo-doctor` `src/links/rename.ts`). An org's repos use the org's scope
  (`@neat-evolution/...`).
- **`repo-doctor rename <folder>`:** Run from the owner repo's root on the first cross-repo
  customer. It writes `@<owner>/<repo>-<folder>` (`--to` for another) into `package.json`, every
  dependency key on it, the import specifiers, and the docs (whole-name matches only), runs `yarn`
  for the lock, and prints what is left: drop `"private": true`, add `publishConfig`
  ([../../toolchain/references/sharing.md](../../toolchain/references/sharing.md)), and re-link any
  consumer that linked the old name. Commit it as its own `refactor(<folder>)`.
- **Registry and visibility:** TS libraries go to the GitHub Packages registry, scope `@heygrady`
  (an org's repos use the org's scope, as `neat-js` does `@neat-evolution`), configured via the
  `npmScopes` block in `.yarnrc.yml`. GitHub sets a package's visibility from the repo it links to
  (`repository`); unlinked, it is private. Public is a future, explicit decision; `vibes.json`
  `visibility` records it. Consumers subscribe through the yarn contract (`^` range, `yarn up`);
  for `uv`, the same contract runs on git sources and tags. `vibes-repo` publishes its own tools to
  GitHub Packages this way, privately.

## Python and git sources

- **Names stay:** Python packages keep their names because a git source has no namespace
  (`repo-doctor` `docs/links.md`).
- **Git source pinned to version tag:** Python packages are a git source pinned to the version tag
  (`<folder>@<version>`, which `vibes-publish version` writes), with `subdirectory`: our private
  registry for now. The release is the push of the tag. Differences from a registry: no version
  ranges (you pin a tag); `uv.lock` pins the commit; two pins of different tags of one package
  (yours and a dependency's) conflict, and `uv` says so ("conflicting URLs"); auth is git
  credentials.
- **Future private index:** Not yet set up: GitLab's free PyPI registry (private and works with
  `uv` today, but a second account and token) or Astral's `pyx` (`uv`-native, but beta behind a
  waitlist, and Astral is joining OpenAI). Switching is configuration: `vibes.json`
  `{ "crossRepo": { "pin": { "backend": "index", "index": "<name>" } } }`, then `pin` writes a named
  explicit `[[tool.uv.index]]` and a version range, and publishing becomes
  `uv publish --index <name>` with the token from the environment.

## Tokens

The npm token is the owner's, at user level (`~/.yarnrc.yml` `npmRegistries`, or
`YARN_NPM_AUTH_TOKEN` in CI), never in a repo. Python's git source uses the machine's git (`ssh`).

## Repos with no remote

A repo with no remote, or one that opts out (`vibes.json` `publish.remote: "none"`), treats the
remote and registry stages of publishing as no-ops, with the reason printed (`publish` skill, The
stages): its versions and tags are local.

- `repo-doctor pin` says so and keeps the link: TS has no registry release (the registry step needs
  the github stage), and Python has no fetchable tag.
- A git source at the local checkout (`git = "file:///<path to its checkout>"`, by hand) pins and
  reproduces, but only on this machine; it becomes the `ssh` URL once the repo has a remote.
