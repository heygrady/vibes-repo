---
repo: tecmo-super-bowl
skills: [toolchain, package-doctor, work-loop]
agent: Opus (working agent), Deno exit pass 1 in tecmo
date: 2026-11-07
---

tecmo Deno exit pass 1: vibes-hooks `--runner node`, then the Yarn root beside Deno (92 generated
`package.json`, `nodeModulesDir: "manual"`), loose-mode config and baselines, hooks on Yarn.

## Friction

- **`pkg-doctor fix` has no rule filter.** Adoption step 4 asks for "`pkg-doctor fix` for uv
  registration"; `fix` applies every fixable finding, so in a scratch copy it also moved the Astro
  app's 83 test files into `tests/` (tests-layout). I reverted and skipped the uv fix (baselined).
  Suggest `pkg-doctor fix --rule uv-root-dependency,uv-source` (or `--only`).
- **`pkg-doctor fix` breaks a root pyproject that has no `[project]` table.** tecmo's root has
  `[tool.uv]` and `[tool.uv.workspace]` only; the uv-root-dependency fix appended `[project]
  dependencies = [...]` with no `name`, and `uv lock` then fails ("`project.name` field is not
  set"). It should add a full `[project]` (name, version, requires-python) or say it can't.
- **tests-layout goes quiet when a Deno member gains a `package.json`.** Before: 53 tests-layout
  warnings (adjacent `*_test.ts`, deno kind). After adding `package.json` beside `deno.json`: 5,
  all `test/` folders; the ~530 `*_test.ts` files beside the code are no longer reported for the
  node kind, so the baseline records less debt than there is.
- **`uv sync` (the standard's `yarn && uv sync`) strips extras from a shared `.venv`.** In tecmo
  the root `.venv` carried the 47 packages of `tecmo-scouting-report-mining[identity-nlp]`; one
  `uv sync --locked --offline` removed them under live agents. Restored with
  `uv sync --locked --inexact --extra identity-nlp` (needed the network: the spaCy wheel was no
  longer cached). The toolchain skill could warn: in a repo whose `.venv` holds extras, use
  `--inexact` or name the extras.
- **commit-everything (from the Haiku pass):** its grouping script used bash `mapfile`
  (missing in macOS bash 3.2), so a group's path list came out empty and `git add -A -- <empty>`
  staged the whole tree: tecmo `d8d46513` holds the 92 `package.json` plus 97 unrelated files.
  The skill could say: guard empty groups, and no `mapfile` on macOS.

## Wrong or out of date

- tecmo plan (project 55) and vibes 03-legacy-mode both say "football-scans runs
  `nodeModulesDir: "manual"` on the same stack". football-scans has no `deno.json` any more, so
  there was no reference to copy; the flip had to be proven in a scratch copy (it worked: same
  `deno check`, same 3,393/18/28 test result).

## Suggested polish

- git-hooks docs, `--runner node`: mention the `format` override for a Deno repo
  (`["deno", "fmt", "-q"]` on `^(apps|packages|tools)/` paths), since the default formatter is
  `yarn vp fmt` only when `vite.config.ts` exists, and adding `vite.config.ts` early (pass 1)
  would otherwise switch the hook to oxfmt before the repo's whole-tree format pass.
