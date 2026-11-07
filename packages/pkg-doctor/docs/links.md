# Links between repos (`src/links/`)

One verb set for both languages, so no repo reinvents uv linking (owner, 2026-11-07: "make it
easy in our tooling"). Yarn's model is the template: a **link** is a local folder standing in
for a package (Yarn's `portal:`); a **pin** is the portable form another machine can install.
When to use which: the cross-repo skill.

| | TS | Python |
| --- | --- | --- |
| `link <path>` | `"<name>": "portal:<absolute path>"` in the root `resolutions`, what `yarn link` writes; `"*"` in the root devDependencies when nothing declares it | `<name> = { path = "<relative path>", editable = true }` in the root `[tool.uv.sources]`; the name in the root `dependencies` when nothing declares it |
| `pin <name>` (`unlink`) | the resolution removed; each declaration set to `^<version>` (GitHub Packages) | `<name> = { git = "<origin>", tag = "<folder>@<version>", subdirectory = "<path in the host>" }` |
| `pin --backend index` | — | a named `[[tool.uv.index]]` (`explicit = true`), `<name> = { index = "<index>" }`, `"<name>>=x,<y"` in each declaration |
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
- **The install** runs after a change: `yarn`, or `uv lock --upgrade-package <name>` (pin only)
  then `uv sync --inexact` (inexact, so extras other agents installed stay). `--no-sync` prints
  the commands instead. A refusal changes nothing; a failed install keeps the manifest change.
- **The standing links** to the standard's own tools (anything inside the vibes-repo checkout
  pkg-doctor runs from, and their `"*"` devDependencies) are not listed.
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
published), `tests/rules/links.test.ts` for the warning.
