# Links between repos (`src/links/`)

One verb set for both languages, so no repo reinvents uv linking (owner, 2026-11-07: "make it
easy in our tooling"). Yarn's model is the template: a **link** is a local folder standing in
for a package (Yarn's `portal:`); a **pin** is the portable form another machine can install.
When to use which: the cross-repo skill.

| | TS | Python |
| --- | --- | --- |
| `link <path> [--to <dir>]` | `"<name>": "portal:<absolute path>"` in the root `resolutions`, what `yarn link` writes (Yarn reads resolutions only at the root); when nothing declares it, `"*"` in the dependencies of the `--to` workspace, else in the root devDependencies (root tooling) | `<name> = { path = "<relative to the member>", editable = true }` in the `[tool.uv.sources]` of the one member that declares it, where `uv add --package <m> --editable` writes it; the root's old line for it (source, non-member dependency) is dropped. Declared by two or more members: one shared line in the root's sources. Declared by none: refused unless `--to <member>` names it, which adds the dependency there |
| `pin <name>` (`unlink`) | the resolution removed; each declaration set to `^<version>` (GitHub Packages) | `<name> = { git = "<origin>", tag = "<folder>@<version>", subdirectory = "<path in the host>" }`, in whichever pyproject holds the source |
| `pin --backend index` | — | a named `[[tool.uv.index]]` (`explicit = true`) at the root, `<name> = { index = "<index>" }` where the source was (a member may name a root index), `"<name>>=x,<y"` in each declaration |
| `links` | linked: `portal:`/`link:`/`file:` outside the repo; pinned: a range in a scope `.yarnrc.yml` routes to GitHub Packages | linked: a `path` source outside the repo; pinned: a `git` or `index` source |

- **The host** is the folder's repo (`git rev-parse --show-toplevel`). Its tags are
  `<folder>@<version>` (the publish skill); `pin` takes the newest unless `--tag` names one.
- **Python's git URL** is the host's `origin`, with scp form (`git@github.com:o/r.git`) rewritten
  to `ssh://git@github.com/o/r.git`, which uv needs. A host with no remote is refused and the link
  stays: there is nothing portable to pin to.
- **A TS pin** is refused, the link staying, when the host package is `"private": true` or has
  no `publishConfig.registry`: it cannot be on GitHub Packages.
- **A bump** is `pin <name> --tag <new tag>` on a package already pinned: the git URL and
  subdirectory stay, the tag moves. The lock follows with `uv lock --upgrade-package <name>`.
- **The index backend** is future, not yet set up anywhere: it writes config and publishes
  nothing. `vibes.json` `{ "crossRepo": { "pin": { "backend": "index", "index": "<name>" } } }` makes it the
  repo's default, so switching backends is one line; flags win over the file. The index's URL
  is needed once (`--index-url`), to declare it; its token comes from the environment
  (`UV_INDEX_<NAME>_PASSWORD`), never the file.
- **The install** runs after a change: `yarn`; for Python `uv lock` (link) or
  `uv lock --upgrade-package <name>` (pin), then `uv sync --inexact` (inexact, so extras other agents installed stay). `--no-sync` prints
  the commands instead. A refusal changes nothing; a failed install keeps the manifest change.
- **Several at once** (`pinMany`, what the flow ceremony calls): links that need each other cannot be
  pinned and installed one at a time (a still-portal tool needs a `workspace:*` sibling; rig-core
  needs match-core, and uv refuses "conflicting URLs"). `pinMany` pins them all without an
  install, then returns one install per language: `yarn`, and `uv lock --upgrade-package <each>`
  with one `uv sync --inexact`. All or nothing: a refused link (no remote, no tag) puts every
  manifest, `.yarnrc.yml` included, back as it was and names the link. A TS pin of `@heygrady`
  packages also applies the `yarn-github-scope` fix to `.yarnrc.yml`.
- **No tag yet**: the refusal names the missing `<folder>@<version>` tag and says the host repo's
  ceremony makes it (`noTagMessage`, `src/links/host.ts`); pin after it has run.
- **Drift** (`links`, `src/links/drift.ts`): a pinned link whose host has a local checkout is
  compared with that checkout's `latestTag`. Python: the checkout at `~/projects/<repo from the
  git URL>` (the same `~/projects/<repo>` convention as the vibes-repo lookup), against the
  pinned tag. TS (`tsHostOf`): the standard's checkout for its own tools, else a
  `~/projects/<repo>` whose name starts the package's (`@heygrady/<repo>-<folder>`) and has a
  workspace by that name, against the range's base version (`^0.1.0` is `0.1.0`; the lock may
  hold a newer patch, so this reads the pin, not the install). When a newer `<folder>@<version>`
  tag exists the line ends `  behind: <tag>` and `--json` carries `latest`. The standard's tools,
  pinned from GitHub Packages in a GitHub-mode repo (`findLinks(..., { standingPins: true })`),
  are listed only when behind. No checkout or no newer tag prints nothing extra; it never warns
  or fails (informational), and it reads nothing from the network.
- **Bump-all** (`pin --latest`, `pinLatest` in `src/links/ops.ts`): every pinned link that drift
  says is behind is re-pinned to that tag through `pinMany` (one change, one install per
  language). Ranges stay Yarn's caret (owner, 2026-11-09): the lockfile decides what installs,
  so the bump is what matters, and this makes it one command. `pin --latest <name>` does one.
- **The standing links** to the standard's own tools (anything inside the vibes-repo checkout
  pkg-doctor runs from, and their `"*"` devDependencies) are not listed by default: they are
  exempt only where they cannot reach CI. `findLinks(root, standard, { includeStanding: true })`
  lists them. `vibes-flow` sets it in a GitHub-mode repo (`vibes.json` `publish.prs`), so
  `ceremony` pins them for the PR (a `portal:` to a folder on this machine fails CI at
  `yarn install`) and relinks them on the next branch, and `status` counts them. Inside
  vibes-repo itself nothing is a link: its tools are in the repo. `links` and the `check` warning
  keep the default (not listed).
- **`check`** warns `cross-repo-link` once per linked package, never as an error, so the plan to
  pin stays in view; `baseline --init` does not record it.

## `rename <folder> [--to <name>]` (`src/links/rename.ts`)

The owner repo's side of a package's first cross-repo customer (the name rule: cross-repo
skill). `publishedName` is `@<scope>/<repo>-<folder>`: the scope is `.yarnrc.yml`'s one GitHub
Packages scope (else `heygrady`), the repo the root `package.json` name (else the folder). It
rewrites every whole-name match of the old name (never a longer name it prefixes) in the
repo's tracked and unignored files, except locks: the name, dependency keys, imports, docs.
Then `yarn` (or `--no-sync` prints it) and `todo:` lines (drop `private`, add
`publishConfig`, re-link consumers). Refused, changing nothing: a folder with no
`package.json` (Python keeps its name: a git source has no namespace), or a name already
right. Tests: `tests/links/rename.test.ts`.

Tests: `tests/links/` (temp host repos with tags and an optional remote; nothing is installed or
published), `tests/rules/links.test.ts` for the warning, `tests/links/drift.test.ts` for drift.
