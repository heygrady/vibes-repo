# Links between repos (`src/links/`)

One verb set for both languages, so no repo reinvents uv linking (owner, 2026-11-07: "make it
easy in our tooling"). Yarn's model is the template: a **link** is a local folder standing in
for a package (Yarn's `portal:`); a **pin** is the portable form another machine can install.
When to use which: the cross-repo skill.

| | TS | Python |
| --- | --- | --- |
| `link <path> [--to <dir>]` | `"<name>": "portal:<absolute path>"` in the root `resolutions`, what `yarn link` writes (Yarn reads resolutions only at the root); when nothing declares it, `"*"` in the dependencies of the `--to` workspace, else in the root devDependencies (root tooling) | `<name> = { path = "<relative to the member>", editable = true }` in the `[tool.uv.sources]` of the one member that declares it, where `uv add --package <m> --editable` writes it; the root's old line for it (source, non-member dependency) is dropped. Declared by two or more members: one shared line in the root's sources. Declared by none: refused unless `--to <member>` names it, which adds the dependency there |
| `pin <name>` (`unlink`) | the resolution removed; each declaration set to `^<version>` (GitHub Packages) | `<name> = { git = "<origin>", tag = "<folder>@<version>", subdirectory = "<path in the host>" }`, in whichever pyproject holds the source. A **first pin** (neither linked nor pinned yet) finds the host by name (`findPyHost`: the standard's checkout, then each `~/projects/<repo>` with a uv member of that name) and writes the source in the one member that declares it, else at the root, adding it to the root's `[dependency-groups] dev` when nothing declares it (root tooling, like `vibes-test-impacted`) |
| `pin --backend index` | — | a named `[[tool.uv.index]]` (`explicit = true`) at the root, `<name> = { index = "<index>" }` where the source was (a member may name a root index), `"<name>>=x,<y"` in each declaration |
| `links` | linked: `portal:`/`link:`/`file:` outside the repo; pinned: a range in a scope `.yarnrc.yml` routes to GitHub Packages | linked: a `path` source outside the repo; pinned: a `git` or `index` source |

- **The host** is the folder's repo (`git rev-parse --show-toplevel`). Its tags are
  `<folder>@<version>` (the publish skill); `pin` takes the newest unless `--tag` names one. For
  Python, the newest whose `requires-python` at that tag admits this repo's floor (its root
  `requires-python`, else `.python-version`: uv locks for the whole range, so rig-core 0.20.0 on
  `>=3.13` breaks a 3.12 repo's `uv lock`); the newer tags it skipped are printed with their
  range (`src/links/python-compat.ts`). `links` and `pin --latest` read it the same way.
- **Python's git URL** is the host's `origin`, with scp form (`git@github.com:o/r.git`) rewritten
  to `ssh://git@github.com/o/r.git`, which uv needs. A host with no remote is refused and the link
  stays: there is nothing portable to pin to.
- **A TS link is a set** (`src/links/ts-set.ts`): a `workspace:` dependency of the linked package
  (in `dependencies`, `optionalDependencies` or `peerDependencies`, and theirs in turn) resolves
  only inside its own repo, so `link` also writes a `portal:` resolution for each one from the
  same checkout. That portal alone is enough for Yarn; only the named package is declared. The
  TS twin of pinning a Python set at one tag. A link without the rest of its set (`yarn` stops
  with "Workspace not found") is a `cross-repo-link` warning, standing links to the standard
  included, and a `warn:` line in `links`, each naming the `repo-doctor link <dir>` that links the
  set. `--json` lists the links only.
- **Hops** (`src/links/hops.ts`, `findHops`): a linked package's own links, the second hop and
  on. TS: the host root's `portal:`/`link:`/`file:` resolutions to folders outside the host that
  the package or its same-checkout set (`tsSiblings`) installs (`dependencies`,
  `optionalDependencies`, `peerDependencies`; the host's dev tooling is not reached). Python: the
  uv `path` sources outside the host for the package's runtime dependencies, in its pyproject or
  the host root's, and those of each host member it reaches through `{ workspace = true }`.
  Followed breadth first, so each package is listed once with the shortest path; one the
  consumer links itself, or a link back into the consumer, is not listed. Links into the standard
  count here (a hop is never standing: the consumer did not choose it). Each is a
  `cross-repo-link` warning (`hop <name>`) naming the path and the `pin` of the first link that
  clears it, and a line in `links`: `py  hop     <name>  <absolute folder>  (via a > b;
  <manifest> in <host>)`. `--json` lists the links only. Pins are not followed: a pinned package's
  dependencies come from its tag.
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
  packages also applies the `yarn-github-scope` fix to `.yarnrc.yml` (the route, and every routed
  scope's exemption from the age gate).
- **A host release pins as a set** (`pin <name>`, `pinNamed` and `pinSet` in
  `src/links/py-set.ts`; ticket 261108-standards-pin-same-tag-for-workspace-deps). A Python
  package's workspace siblings in its host come from the same commit: rig-core on match-core,
  `{ workspace = true }` there. A consumer that takes both (linked or pinned) and pins them at
  different tags gets uv's "conflicting URLs for match-core". So `pin <name>` reads the host's
  manifests at the tag (`git show <tag>:<folder>/pyproject.toml` for every pyproject there) and
  takes, with `name`, each of the consumer's packages from that host that depends on it or that
  it depends on, directly or through other host packages; all are pinned at one tag through
  `pinMany`. The tag: `--tag` when given (the set takes it); else the newest tag of the set's
  dependent, the package nothing else in the set depends on, since its release names the commit
  its dependencies were released with (pinning match-core pins it at `rig-core@<newest>`, even
  when `match-core@<newer>` exists: it moves when rig-core releases). Two dependents whose
  newest tags are different commits cannot share one: refused, naming both tags, asking for
  `--tag`. A package with no tie, or no checkout here (no `~/projects/<repo>` for a pin), is
  pinned alone as before. This is policy, not a guess: the graph is the host's, at the tag.
  `pin --latest` moves a behind Python package with its set the same way, and a package whose
  own newest tag is older than its set's (host-core beside rig-core) takes the set's tag. Every
  uv member with a source for the package moves, including one with a `package.json` beside its
  `pyproject.toml`; `pinMany` refuses, restoring everything, when a member is left at another
  tag (`splitSources`). The root `[tool.uv] override-dependencies` lines for the pinned
  packages (`"<name> @ git+<url>@<tag with %40>#subdirectory=..."`) move to the same tag
  (`moveOverrides`, `src/links/py-overrides.ts`); other override lines and comments stay.
- **The pins a batch leaves must agree** (`disagreement`, `src/links/py-agree.ts`, run by
  `pinMany`, so by `pin`, `pin --latest` and the flow ceremony): refused, changing nothing and
  naming both tags, when (a) a pinned package depends on a host sibling pinned at a tag on
  another commit (a split set), or (b) a tagged package's own pyproject at its tag pins a
  package (a git source with a tag) at another tag than the batch does (`embeddings@0.1.0`
  pinning match-core at `rig-core@0.3.0` while the batch pins `rig-core@0.2.0`). Only pairs
  touching the batch, and only packages with a checkout here, are read.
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
  says is behind is re-pinned to that tag (a Python one with its set, above) through `pinMany` (one change, one install per
  language). Ranges stay Yarn's caret (owner, 2026-11-09): the lockfile decides what installs,
  so the bump is what matters, and this makes it one command. `pin --latest <name>` does one.
- **The standing links** to the standard's own tools (anything inside the vibes-repo checkout
  repo-doctor runs from, and their `"*"` devDependencies) are not listed by default: they are
  exempt only where they cannot reach CI. `findLinks(root, standard, { includeStanding: true })`
  lists them. `vibes-flow` sets it in a GitHub-mode repo (`vibes.json` `publish.prs`), so
  `ceremony` pins them for the PR (a `portal:` to a folder on this machine fails CI at
  `yarn install`) and relinks them on the next branch, and `status` counts them. Inside
  vibes-repo itself nothing is a link: its tools are in the repo. `links` and the `check` warning
  keep the default (not listed).
- **`check`** (a repo rule here, which `pkg-doctor check` runs too) warns `cross-repo-link` once per
  linked package, never as an error, so the plan to pin stays in view; `baseline --init` does
  not record it. Its `yarn-github-scope` rule reads `yarnrcMissing` and its fix is `fixYarnrc`
  (`src/links/yarnrc.ts`), which `pinMany` also applies.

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

Tests: `tests/links/` (temp host repos with tags and an optional remote, built in
`tests/links/hosts.ts`; nothing is installed or published): `ops.test.ts` for link and pin (the
set tests beside "pins every member"), `pin-many.test.ts` for batches and their agreement,
`drift.test.ts` for drift, `yarnrc.test.ts` for `.yarnrc.yml`, `hops.test.ts` for hops (a
three-repo Python chain through a workspace sibling, once-only, a TS host's installed portals
against its dev tooling, and the warning). The `cross-repo-link` warning's
test is `tests/rules/links.test.ts`.
