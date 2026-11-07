# Migrations

One per kind of finding. Each keeps behavior identical; run the package's tests before and after.

## No manifest (`manifest`)

A folder of scripts. Decide its language (the one its code is in) and add the manifest:

- **Python:** a `pyproject.toml` with `[project]` (`name` = the folder name with the repo's
  prefix, `version = "0.0.0"`, `description`, `requires-python` from the root, `dependencies` =
  the workspaces and libraries it imports). Copy `[build-system]` from a sibling. Then
  `pkg-doctor fix <dir>` registers it and `uv sync` installs it. If the code is still flat
  (`run.py` at the top), that is the next migration; until it lands, mark the member virtual
  instead of adding a backend:

  ```toml
  [tool.uv]
  package = false
  ```

  A virtual member is registered, its dependencies install, the checks see it, and nothing is
  built. Without either a backend or `package = false`, uv tries to build it with setuptools as
  soon as the root depends on it, and `uv sync` breaks for everyone.
- **TS:** a `package.json` (`name`, `private: true`, `"type": "module"`, `exports`). Yarn finds it
  through the root globs after `yarn`.

Once code-rules can see the folder it may flag imports it could not see before. A deep import
(`from block_store.flags import x`) is fixed by adding `x` to the dependency's entry file as a
named re-export, then importing it from the package name.

Scripts that import each other by bare module name (`import rented_gpu as rg` with `sys.path`
tricks) keep working while the files stay put; the layout migration replaces the tricks with
package imports.

## Flat Python layout (`python-layout`)

Move the modules into `src/<module>/`, add `__init__.py` (a docstring and the public re-exports),
and change imports between them to `from <module>.x import y`. Then:

- entry scripts: `[project.scripts]` (`x = "<module>.cli:main"`) or `python -m <module>`; update
  every doc, script, job spec and workflow that ran `python path/to/file.py`;
- tests: import the package instead of loading files by path (`spec_from_file_location`) or
  adjusting `sys.path`;
- files shipped somewhere else as plain files (to a pod, a host): keep shipping them by path, or
  ship the package; decide per job and write it in the README;
- module state assigned from outside (`mod.X = ...`) keeps working only if the readers still look
  it up on that module.

## No build backend (`python-build`, `python-virtual`)

Copy a sibling's `[build-system]` (and `[tool.hatch.build.targets.wheel] packages = ["src/<module>"]`
for hatchling). Needs the src layout first.

## TS entry and exports (`node-exports`, `node-entry`, `node-esm`)

`exports: { ".": "./src/index.ts" }`, `"type": "module"`, a `src/index.ts` that only re-exports
named things (code-organization skill). Imports end in `.ts`. Apps are exempt from the entry rule.

## Tests and README (`tests`, `readme`)

`tests/` mirroring the modules. `README.md`: what the package owns (one line, the same as its
ownership-map row), how to run it, its layout.

## Registration (`uv-*`, `yarn-workspace`, `node-internal-dep`)

`pkg-doctor fix`. A node workspace outside the root globs: add its folder's glob to the root
`workspaces`, not the single folder.
