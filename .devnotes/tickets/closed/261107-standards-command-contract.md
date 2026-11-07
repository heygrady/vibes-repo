---
title: Command contract and the AGENTS.md policy (agents-doctor)
status: closed
track: standards
created: 2026-11-07
updated: 2026-11-07
---

## Done when

- [x] Command contract in [skills/toolchain/references/commands.md](../../../skills/toolchain/references/commands.md): root scripts `fmt`/`check`/`test`/`test:slow`/`build`/`dev` with `:ts`/`:py` parts; names follow Vite+, then Deno, Cargo, then Yarn/uv/ty/ruff/tsc; focused-test recipes (vitest, pytest); per-package patterns (yarn workspaces, `vp run`, `uv --package`); apps section (Astro, FastAPI); the operator owns dev servers; the package contract.
- [x] New skill [agents-doctor](../../../skills/agents-doctor/SKILL.md): policy, procedure, template in `references/template.md`.
- [x] code-rules `agents-md` rule: unknown yarn script or deno task, broken relative links, 150/60-line budgets, nested AGENTS.md without CLAUDE.md; with tests.
- [x] git-hooks dropped the unused `test:fast` gate lookup (`test` is the fast tier).
- [x] vibes-repo, text-geometry and football-scans renamed `format` to `fmt`; their AGENTS.md files follow the template.
- [x] tecmo dogfood: agents-doctor run by a Sonnet agent; root AGENTS.md 288 to 149, agents-md findings 8 to 0; its ten findings folded into the skill (Deno commands table, shared resources slot, cross-cutting rules, missing skill links, out-of-scope untracked files).

## Log

- 2026-11-07: done. Customer-visible: `yarn format` is now `yarn fmt` (`vp check --fix` plus ruff fixes); git-hooks no longer looks for `test:fast`; code-rules now checks AGENTS.md files. A contract change means an agents-doctor pass per customer. Open work for tecmo's task renames is in [261106-adoption-tecmo](../open/261106-adoption-tecmo.md).
