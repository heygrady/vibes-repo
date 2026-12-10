# tecmo: splitting dual-language packages surfaces hidden Python deep imports

From tecmo-super-bowl ticket `261107-split-dual-language-packages` (2026-12-10).

## What got in the way

- **code-rules has no Python subpath exports.** A dual-language folder (package.json and
  pyproject.toml together) is read as a TS workspace, so its Python module is never an import
  owner and deep imports of it are invisible. Split it and every
  `from tecmo_x.<module> import ...` elsewhere becomes a `deep import` error: 40 for local-paths
  (fixed by re-exporting from `__init__`), 378 for player-identity and 242 for article-corpus
  (stopped). The baseline only shrinks, so the only way to record them is
  `baseline --init --force`. Proposal: let a Python workspace declare public modules (for example
  `[tool.vibes] exports = [...]`), the twin of `package.json` `exports`; mirror packages have a
  module-level public surface by design.
- **The same blindness hides undeclared dependencies.** The unsplit folders' Python files are
  checked against the TS manifest's dependencies, so their imports of a newly split Python member
  read as undeclared. tecmo carries a transitional `import-boundary` `off` entry for them.
- **No skill guidance for splitting a mirror.** package-doctor, code-organization and split-file
  do not say how to split a dual-language folder: which half keeps the folder (tecmo picked the TS
  half, Python to a `-py` sibling, after vibes-repo-example's `example-cli-ts`/`-py`), where data
  both halves read lives (tecmo keeps Python package data and lets TS import it by path, a
  declared `off`), and what moves with the uv member (rented-GPU uploads derive `resources/` from
  members; folders left in the TS half need a `package-data.json` row).
