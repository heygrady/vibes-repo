# Rules and config (`src/rules/`, `code-rules.json`)

The [README](../README.md) lists what errors and what warns. The config details:

- **Exemptions** are `{ "max": <lines>, "reason": "<why, usually a ticket>" }` per file, with `max`
  above the file's current size. The file may not grow past `max`; the exemption is removed when
  the split lands.
- **Ownership map:** the workspace table is read from `ownershipDoc` in `code-rules.json`, or else
  the first of `docs/code-organization.md` and `AGENTS.md` that exists. A workspace with no row is
  a warning; with no doc at all, the warning names `AGENTS.md` (where the standard keeps the map).
- **Root:** the directory the CLI runs in, or the first argument.
- **Workspaces** (`src/workspaces.ts`): every folder under `apps/`, `packages/`, `tools/` and
  `templates/`. `package.json` makes it node (a `deno.json` beside it is Deno config),
  `pyproject.toml` Python, `deno.json` alone a Deno member. A Deno member's name is its
  `deno.json` `name`; its `exports` keys are public subpaths (`@x/ids/join` is fine when it
  exports `./join`; any other subpath is a deep import); `mod.ts` counts as an entry file; it
  declares no dependencies, so it is never "undeclared", and what it imports is its dependency
  list for `dependency-direction`. A Python workspace with a `deno.json` is imported from TS by
  the Deno name. A folder with no manifest gets the per-file rules (size, entry files, folders,
  relative imports out of it). Files git ignores (build output) are skipped; outside a git work
  tree every file counts.
- **Entry files** (`re-exports`, `src/rules/entry-files.ts`): an `index.ts` or `__init__.py` that
  holds only imports, re-exports and the name list (`export { a }` after an import in TS,
  `__all__` in Python) is the right shape and never warns. It warns only for code beyond that
  ("holds code beyond imports and ..."), for `export * from`, and for re-exports in a file that is
  not an entry file. This agrees with `import-boundary`, which asks packages to import through
  that entry.
- **A folder wrapping one module** (an index or `__init__` plus one file) warns: demote it to a
  flat file. A folder named `commands` is exempt: it is a CLI's route target, one module per
  command (cli-feature skill), and a new tool starts with one.
- **AGENTS.md files** (`src/rules/agents.ts`, the agents-doctor skill's mechanical half): every
  AGENTS.md git tracks, outside `.devnotes/`. A `yarn <name>` or `deno task <name>` inside
  backticks or a fenced block must be a Yarn command, a script or task in the nearest manifest or
  one above it, or a root `node_modules/.bin` entry (error); a relative link must resolve
  (error); the root file warns past 150 lines and a nested one past 60; in a repo with a root
  `CLAUDE.md`, a nested AGENTS.md with no `CLAUDE.md` of `@AGENTS.md` beside it warns.
- **Root scripts** (`src/rules/scripts.ts`): every root `package.json` script and `deno.json`
  task is a contract name (`fmt`, `fmt:check`, `lint`, `check`, `test`, `test:slow`, `build`,
  `dev`), a part of one (`<name>:<part>`, such as `check:py` or `test:e2e`), or named in code in
  the root AGENTS.md (`yarn x`, `deno task x` or a bare `x`); anything else fails, so the
  convenience layer cannot grow back (toolchain skill, `references/commands.md`, "Scripts and
  tasks: what earns a name"). A legacy repo's existing sprawl goes in its baseline, keyed
  `root-scripts script <name>` on the manifest, and shrinks as tasks are documented and deleted.
- **Root fan-outs** (`src/rules/fanout.ts`): the root `test:slow` and `test:e2e` have no root
  runner; they fan out to the packages that declare them (test-tiers skill), following
  `yarn <script>` calls into the root's parts. A `yarn workspaces foreach ... run <script>` whose
  colon-named script the root declares and no workspace does is an error: Yarn's cross-workspace
  fallback runs the root's script in every workspace and it never ends. A root tier that runs
  `vp test`, `vitest` or `playwright test` itself warns (`pytest -m slow` is Python's fan-out).
- **Cross-repo links** (`cross-repo-link`, `src/rules/links.ts`): a warning, never an error, for
  each dependency resolved from a folder outside the repo: a `portal:`, `link:` or `file:`
  specifier in the root `resolutions` or any workspace's dependencies (what `yarn link` writes),
  or a `path` source in a `[tool.uv.sources]` table. Links are fine while developing; the list
  keeps the plan to publish and unlink in view (the cross-repo skill). Links into the vibes-repo
  checkout code-rules runs from (the standard's own tools) are not listed. `baseline --init`
  never records them: a link is a plan, not debt.
