---
repo: vibes-model (with football-scans and tecmo-super-bowl as consumers)
skills: [work-loop, package-create, package-doctor, code-organization, cli-feature, data-migration]
agent: claude-opus-5-5, the migration-toolkit burndown agent
date: 2026-11-07
---

I seeded vibes-model's `packages/match-core` from five hard cases (boxes and frames, alignment
and placement, id carry, tecmo's placers, the migration contract), then wrote a codemod
(`match_core.rebase`) for the simple copies.

## Friction

- `pkg-doctor link <path> --to <workspace>` rewrote the consumer's `pyproject.toml` and dropped
  every inline comment in the dependency list (block-store and documents in football-scans). I
  restored them by hand and noted it in data-migration's `references/toolkit.md`. The tool
  should keep comments, for example with a TOML editor that round-trips, or by editing only the
  lines it adds.
- In vibes-model, code-rules `import-boundary` flags `match_core.migrate` as a deep import even
  from another workspace in the same repo. The fix was to put the migration names on
  `match_core`'s `__init__`. A name that is both a module and a function (`place`) can't go on
  the surface without shadowing the module, so its row-level wrapper got its own name
  (`place_in_row`). No skill says how a surface handles that case; code-organization could say
  it in a line.
- cli-feature says Python CLIs use cyclopts, but match-core's contract is "stdlib only". The
  codemod is `python -m match_core.rebase` on argparse, with exit codes 0 and 2 and `--json`. If
  that should become a `[project.scripts]` entry, cli-feature needs an exception for stdlib-only
  libraries.

## Worked well

- Characterisation first (golden fixtures of real outputs, and replays of the old module
  against the new) caught three contract mismatches with shipped files before anything moved:
  coverage rounding, the 0.0 for an empty text, and the shipped cause strings.
- `ruff check --fix` after the codemod deleted an import that was kept only for a test's
  `m.edit_distance`. The codemod now reports that case as `used outside`.
