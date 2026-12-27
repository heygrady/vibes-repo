# Sharing across repos

This document owns the **mechanics of sharing packages across repos** in TypeScript (Yarn and
GitHub Packages) and Python (uv, git tags, and editable paths). It exists to document what
`repo-doctor link`, `pin` (or `unlink`), and `links` write and why (repo-doctor `docs/links.md`;
until the repo adds `@heygrady/repo-doctor`, `yarn pkg-doctor <command>` runs the same command).
The examples below use `example-models`' `rig-core`, the first package shared both ways.

- **When to link or publish, tickets, and handoffs:** [cross-repo](../../cross-repo/SKILL.md).
- **Where dependencies belong and the Yarn-to-uv table:** [dependencies.md](dependencies.md).
- **Tokens and repo secrets:** [gh-repo](../../gh-repo/SKILL.md).
- **Release stages and the `private: true` contract:** [publish](../../publish/SKILL.md).
- **Symlinking skills and standards to vibes-repo:** [adopting.md](../../repo-create/references/adopting.md).

## TypeScript

Inside a repo, internal dependencies are `"workspace:*"` (pack and publish rewrite it to the real
version; pkg-doctor's `node-internal-dep` requires it), so a shared package depends on another
normally, not as an optional peer.

### The registry block

Every repo carries this in `.yarnrc.yml` (the template has it), so `@heygrady/*` installs and
publishes through GitHub Packages:

```yaml
npmScopes:
  heygrady:
    npmAlwaysAuth: true
    npmPublishRegistry: "https://npm.pkg.github.com"
    npmRegistryServer: "https://npm.pkg.github.com"
npmMinimalAgeGate: 7d
npmPreapprovedPackages: ["@heygrady/*"]
```

- **`npmMinimalAgeGate` and `npmPreapprovedPackages`** are the age gate and our scope's exemption
  from it (The age gate, below); without the exemption a first pin is refused as quarantined
  (`cross-repo` skill, Pinning traps).
- **The scope is the GitHub account or org that owns the package**: GitHub Packages names npm
  packages `@<owner>/<name>`. The owner's repos use `@heygrady`; an org's repos use the org (e.g.
  neat-js publishes `@neat-evolution/*`; a consumer adds a block for each scope it takes). A
  workspace named for its repo (e.g. `@vibes-repo-example/x`) cannot be published as it is:
  `repo-doctor rename <folder>` makes it `@heygrady/<repo>-<folder>` when it first gets a consumer
  in another repo (the name rule: `cross-repo` skill).
- **Auth is the owner's, at user level**, never in a repo file. `~/.yarnrc.yml`:

  ```yaml
  npmRegistries:
    "https://npm.pkg.github.com/":
      npmAuthToken: <a classic personal access token>
  ```

  GitHub Packages takes only classic tokens (not gh's OAuth token, not fine-grained ones;
  `gh-repo` skill): `read:packages` to install, `write:packages` to publish, and a token is needed
  even for public packages. `yarn npm whoami --scope heygrady` says whether it works. CI sets
  `YARN_NPM_AUTH_TOKEN` instead: `GITHUB_TOKEN` for the repo's own packages; for another repo's
  private packages, a token with `read:packages` in a repo secret (`gh-repo` skill) or that repo's
  package settings granting this repo access.

### The age gate

**Every repo and every machine holds a third-party version back 7 days, and never ours.** A
poisoned release is usually caught and pulled within days, so waiting them out keeps it off our
machines and CI. Holding our own fresh versions back protects nothing and blocks every pin of a
release we just made.

- **Ours is what we route.** Every scope a `.yarnrc.yml` sends to its own registry in `npmScopes`
  (an `npmRegistryServer`), and in an `.npmrc` every `@scope:registry=` line, is exempt, at the
  level that declares it: `@<scope>/*` in `npmPreapprovedPackages`, or
  `min-release-age-exclude[]`. Nothing names `@heygrady`; a collaborator's scope works the same.
- **The repo:** `npmMinimalAgeGate: 7d` (or longer) in `.yarnrc.yml`, so collaborators and CI get
  it too (Yarn's own default is 1 day). The repo rule `age-gate` (`yarn pkg-doctor`) fails on a
  routed scope left out of the exemptions and warns on a missing or shorter gate; `pkg-doctor fix`
  writes the exemptions, `fix --rule age-gate` the gate. A repo opts out in `vibes.json`:
  `"ageGate": { "disabled": "<reason>" }`; the exemptions stay.
- **The machine:** `yarn repo-doctor registry --apply` writes the same gate into `~/.yarnrc.yml`
  and `~/.npmrc` (`min-release-age=7`) with each file's routed scopes exempt (`gh-repo` skill,
  Local secrets).
- **Floors:** Yarn 4.10 and npm 11.10. Older Yarn refuses the keys as unknown settings, so on a
  repo whose Yarn (`yarnPath`, else `packageManager`) is older the rule only warns and `fix` writes
  nothing: upgrade Yarn first (`yarn set version stable`). Older npm warns and ignores
  `min-release-age`.
- **Dependabot** matches it: each npm entry in `.github/dependabot.yml` has a `cooldown` with
  `default-days` of 7 or more that `exclude`s the routed scopes; the rule warns on a mismatch.

### A published package

```json
{
  "name": "@heygrady/example-models-rig-core",
  "version": "0.2.0",
  "repository": {
    "type": "git",
    "url": "https://github.com/heygrady/<repo>.git",
    "directory": "packages/rig-core"
  },
  "type": "module",
  "exports": { ".": "./src/index.ts" },
  "files": ["dist", "src"],
  "scripts": { "build": "vp pack" },
  "publishConfig": {
    "registry": "https://npm.pkg.github.com",
    "exports": { ".": "<what vp pack writes to dist/>" }
  }
}
```

- No `"private": true` (npm's "not a library"; only apps carry it: `publish` skill
  `references/contract.md`): the publish step skips private workspaces. Every workspace it depends
  on is published too (`workspace:*` becomes that package's version on the registry).
- **Visibility** is set by GitHub at the first publish: a package that names its repo in
  `repository` takes the repo's visibility (a private repo, a private package), and one with no
  linked repo is private. A public package is a public repo by a repo-level decision, with
  `"access": "public"` beside the registry (e.g. blog, neat-js).
- The release publishes from the root `release:destinations` script, the github stage's registry
  step (`publish` skill, The stages; the local stage has already run `yarn build`):
  `"release:destinations": "yarn workspaces foreach -A --no-private npm publish --tolerate-republish"`.
  A repo with no remote, or `publish.remote: "none"`, skips it as a no-op.

### Consuming, linking, unlinking

| You want                            | Command                                                    |
| ----------------------------------- | ---------------------------------------------------------- |
| the published package (the default) | `yarn add @heygrady/example-models-rig-core` (a `^` range)    |
| a newer version                     | `yarn up @heygrady/example-models-rig-core`                   |
| a link for active development       | `yarn link ~/projects/<repo>/packages/rig-core`            |
| the link undone                     | `yarn unlink @heygrady/example-models-rig-core`, then `yarn`  |

- `yarn link` writes `"<name>": "portal:<absolute path>"` into the root `resolutions` and leaves
  the dependency's range alone, so unlinking restores the published version. `-r` writes a relative
  path; `--private` is needed only for a workspace marked private (the standing vibes-repo tools).
- **Link a package together with everything it depends on.** A linked package's own `workspace:*`
  descriptor resolves through the consumer's `resolutions` entry for the dependency, so linking one
  alone fails with `Workspace not found` (git-hooks needs publish). Each needs its `portal:`
  resolution and a dependency entry (`"*"` until it is published).
- Never `yarn unlink --all`: it also removes the standing links to vibes-repo's tools.

## Python

uv's conventions. Inside a repo: `[tool.uv.sources] x = { workspace = true }` and
`dependencies = ["x"]`. A cross-repo source goes in the `pyproject.toml` of the **member that
declares it**, beside its dependency, where `uv add --package <m>` puts it; only a source two or
more members share is one line at the root (members inherit the root's sources). Where each thing
belongs, and the Yarn-to-uv table: [dependencies.md](dependencies.md).

**Rejected: carrying Python on Yarn.** Giving a Python package a `package.json` so `yarn link` and
GitHub Packages carry it would point uv sources into `node_modules`, split one dependency across
two locks, and break the rule that a workspace is either node or Python. Python crosses repos the
uv way, below.

### Published: a git source pinned to the tag

```toml
[project]
dependencies = ["rig-core"]

[tool.uv.sources]
rig-core = { git = "ssh://git@github.com/heygrady/<repo>.git", tag = "rig-core@0.2.0", subdirectory = "packages/rig-core" }
```

- `uv.lock` pins the tag's commit. A member it depends on through `workspace = true` is not resolved
  for the consumer: pin each sibling the same way, together, one install (`cross-repo`, "Pinning
  traps").
- uv runs git, so the owner's ssh keys are the auth.
- **Write the table by hand.** `uv add` has no subdirectory flag, and the requirement-URL form
  (`rig-core @ git+ssh://...@rig-core@0.2.0#subdirectory=...`) fails on the tag's `@` ("multiple
  `@` characters"; it would need `%40`).
- **Bump:** change `tag`, then `uv lock --upgrade-package rig-core` and `uv sync`.
- **No remote:** `git = "file:///<path to its checkout>"` with the same `tag` (a bare path is
  refused). It pins, but only on this machine.

Why a tag and not something cleverer: GitHub Packages has no Python registry, so an index is a
server to run (or pay for); wheels on GitHub releases need a release-upload step, a find-links page
and a token for private assets. The tag already exists (`vibes-publish version` writes one per
version), the lock pins its commit, and the release is the push.

### Linking while developing

uv has no link command, and nothing local-only: `uv.toml` refuses `[sources]` ("only applicable in
the context of a project"), and a `uv pip install -e` is undone by the next `uv sync` or `uv run`.
The equivalent of `yarn link` is an editable path source, in place of the git line:

```toml
# packages/span-models/pyproject.toml: relative to the member
rig-core = { path = "../../../example-models/packages/rig-core", editable = true }
```

then `uv lock` and `uv sync --inexact`. Undo it by putting the git line back, then the same.

A private index instead of tags (future, not yet set up) is `pin --backend index`: a named
`[[tool.uv.index]]` with `explicit = true`, `<name> = { index = "<index>" }` and a version range
(repo-doctor `docs/links.md`); publishing is then `uv publish --index <name>`, the token from the
environment.

## Seeing the links

`repo-doctor links` lists what the repo takes from other repos, linked and pinned, both languages;
`pkg-doctor` (check) warns `cross-repo-link` once per linked package. It never fails the check;
links into vibes-repo, where the standard's tools come from, are not listed. Both also follow a
linked package's own links (its host's `portal:` resolutions it installs, its uv path sources):
each is listed once as a `hop` with the path that led to it (`via rig-core > match-core`), links
into vibes-repo included, since the repo depends on that checkout without naming it. Pinning the
first link clears it.
