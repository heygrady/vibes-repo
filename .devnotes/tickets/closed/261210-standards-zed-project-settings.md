# Standardize per-project `.zed/settings.json` across vibes-style repos (disable `detect_venv`, align Vite+ / `oxlint` / `oxfmt` / `ty` / `ruff`)

- **Track:** standards
- **Status:** closed (2026-12-10)
- **Opened:** 2026-12-10
- **Source:** side quest surfaced during multi-repo `agy` / Zed session (`football-scans` + `tecmo-super-bowl`)

## Problem

1. **Zed auto-activates `.venv` in integrated terminals by default (`terminal.detect_venv: "on"`).**
   When an agent or developer launches a multi-repo session (e.g. `agy`) from a Zed terminal opened in one `uv` repo (such as `football-scans`), Zed exports `VIRTUAL_ENV=/path/to/football-scans/.venv` and prepends `football-scans/.venv/bin` to `PATH`. Every child command that `cd`s into another uv workspace (`tecmo-super-bowl`, `vibes-model`, `vibes-repo`) then inherits the wrong `VIRTUAL_ENV`, causing `uv run` mismatch warnings and wrong-venv resolution for bare `python`/`pytest`/`ruff` unless every invocation manually runs `unset VIRTUAL_ENV`.
   - Because all vibes-style Python repos use `uv run`, activating `.venv` in interactive terminals is unnecessary and harmful in multi-repo work.
   - The owner wants this configured **per project** (`.zed/settings.json`), not globally in `~/.config/zed/settings.json`.
2. **Existing Zed language/formatter config is inconsistent across repos.**
   `~/projects/stock-vibes/.zed/settings.json` already has a well-tuned per-project Zed config aligned with the vibes-repo toolchain (`oxlint` + `oxfmt` reading `./vite.config.ts`, `tsgo` / `typescript-ls`, `ty` + `ruff` for Python, disabling `biome`/`prettier`/`eslint`/`pyright`/`basedpyright`), whereas `vibes-repo`, `vibes-model`, `football-scans`, and `tecmo-super-bowl` have no `.zed/settings.json` at all (falling back to global Biome / default Python settings).

## Reference

- `~/projects/stock-vibes/.zed/settings.json` (complete `oxlint` / `oxfmt` / `typescript-ls` / `ty` / `ruff` setup; currently missing `"terminal": { "detect_venv": "off" }`).

## Scope & Plan

1. **Define the standard `.zed/settings.json` template** in `vibes-repo` (and document it in `toolchain` / `repo-create` / `vibes-repo-example` if appropriate):
   - Add `"terminal": { "detect_venv": "off" }` so Zed terminals in `uv` repos never export a stray `VIRTUAL_ENV`.
   - Start from `stock-vibes/.zed/settings.json` and review each block for portability across vibes-style repos:
     - `auto_install_extensions` (`oxc`, `tsgo`, `toml`; `astro` only where Astro is used or kept optional).
     - `lsp` (`oxlint`, `oxfmt` pointing at `./vite.config.ts`, `typescript-ls` without hardcoding a stale `package_version` unless required).
     - `languages`: `oxfmt` + `oxlint` for JS/TS/TSX/JSON/YAML/CSS/HTML/Markdown (disabling `biome`, `prettier`, `eslint`), and `ty` + `ruff` for Python (disabling `basedpyright`, `pyright`, `pylsp`).
   - Note any repo-specific difference (e.g. `tecmo-super-bowl` still uses Deno for TS typing until the Deno exit completes; `vibes-model` is Python-first with no TS code yet).
2. **Roll out `.zed/settings.json` to customer repos:**
   - `stock-vibes`: add `"terminal": { "detect_venv": "off" }` to existing `.zed/settings.json`.
   - `football-scans`: add `.zed/settings.json` (Vite+ TS + uv Python + `detect_venv: "off"`).
   - `tecmo-super-bowl`: add `.zed/settings.json` (with Deno-exit note / TS LS check + uv Python + `detect_venv: "off"`).
   - `vibes-repo` and `vibes-model`: add `.zed/settings.json`.
   - `vibes-repo-example` (template): include `.zed/settings.json` so new repos created via `repo-doctor new-repo` start with it.
3. **Optional defensive follow-up:** consider whether `vibes-flow` / `toolchain` `uv run` recipes should also pass `--no-active` (or strip `VIRTUAL_ENV`) so scripts remain resilient even outside Zed.

## Done when

- `vibes-repo`, `vibes-model`, `football-scans`, `tecmo-super-bowl`, and `stock-vibes` each have a committed `.zed/settings.json` with `"terminal": { "detect_venv": "off" }` and toolchain-aligned `oxlint`/`oxfmt`/`ty`/`ruff` settings.
- Opening a fresh Zed terminal in `football-scans` has `VIRTUAL_ENV` unset (`echo "${VIRTUAL_ENV:-unset}"` prints `unset`).
- `vibes-repo` template / `toolchain` docs mention `.zed/settings.json` so future repos inherit it automatically.

## Log

- 2026-12-10: Rolled out. football-scans (ec9e5cae, on feat/ia-annuals-2026-12), stock-vibes (terminal block added), tecmo-super-bowl and vibes-repo-example (full copy, Astro kept), vibes-repo (no Astro); toolchain SKILL.md gains an "Editor: Zed" section. tecmo keeps `deno.json` but Zed's Deno LSP is not auto-installed, so `typescript-ls` serves TS there. vibes-model (045881a, on chore/zed-project-settings, no Astro) after its release ceremony ended. Branches to land: vibes-repo, vibes-model, vibes-repo-example `chore/zed-project-settings`. Step 3 (`uv run --no-active`) not taken: `detect_venv: off` removes the cause. Open: the owner's fresh-terminal `VIRTUAL_ENV` check in Zed.
- 2026-12-10: Done. Landed: vibes-repo PR #215, vibes-model PR #99, vibes-repo-example PR #11; football-scans, tecmo-super-bowl and stock-vibes ride their open branches. Owner verified a fresh Zed terminal in football-scans prints `unset`. Manual `VIRTUAL_ENV` unset advice removed (tecmo AGENTS.md, two football-scans docs); code that spawns `uv run` in another repo from inside `uv run` keeps stripping it, since `uv run` sets it for children.
