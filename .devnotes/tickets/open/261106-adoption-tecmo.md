---
title: Onboard tecmo-super-bowl in loose mode (the legacy canary)
status: open
track: adoption
created: 2026-11-06
updated: 2026-11-07
---

Plan: [03-legacy-mode](../../projects/03-legacy-mode/README.md) (numbers, boundaries, steps,
open questions). Tools: [261106-standards-legacy-mode](261106-standards-legacy-mode.md).

## Why

Owner (2026-11-06): "I do wonder if we could get tecmo onboarded sooner with a config that relaxed
some of the worst issues as it has some legacy and mixed practices that need to be allowed so that
we can burn them down. But that should not block most of the process. ... tecmo is pretty well
aligned except for some file size issues in the legacy code." Earlier: tecmo is "a heavy lift" and
needs "dedicated attention and planning and decisions about how to clean house."

## What we do with it

Run the normal work loop in tecmo now, police new work through a baseline, and turn the legacy
into tickets with clear boundaries (plan section 3). tecmo's agents are live: every step marked
repo job is announced in tecmo's daily log and waits for a quiet tree. We never edit tecmo's
domain rules; they move into AGENTS.md word for word.

## Done when

- [ ] Owner answers the plan's open questions (commits, blocking hook, devnotes layout, Deno,
      Python deep imports, archive list, who runs it).
- [x] 1. Skills linked (`.agents/skills`, `.claude/skills`). Not a repo job.
- [x] 2. Devnotes moved onto the standard layout (owner 2026-11-07, replacing "declare the
      `.devnotes/agents/` layout"), `.devnotes/README.md` in the standard's form; tecmo track
      `standard`. Repo job.
- [x] 3. AGENTS.md merged: vibes header, tecmo's MUST/SHOULD as "Domain rules" verbatim, nested
      AGENTS.md kept, ownership map in `docs/code-organization.md`. Repo job (~20 min).
- [x] 4. Loose-mode config, deno tasks `check:rules` and `check:packages` (Node by path),
      `pkg-doctor fix` for uv registration, empty street-smith folders removed, baselines taken.
      Repo job (~15 min). Needs the legacy-mode tools.
- [x] 5. `vibes-hooks install --runner node`, gates timed, deno gates blocking per the owner.
      Repo job (~10 min).
- [ ] 6. Boundary tickets filed in tecmo (plan section 3): Python public surfaces and
      `lifecycle.ts` open; the broad ones parked with reopen conditions.
- [ ] 8. Command contract rename (repo job, own pass; see the 2026-11-07 log line below). Now linked from tecmo `261107-root-task-burndown`, which folds it in.
      2026-11-07: the rename now also includes the CI contract names: keep `lint` (`lint:ts`,
      `lint:py`) and `fmt:check` as their own tasks beside `check` rather than folding them in
      (toolchain skill, `references/commands.md`, The CI contract).
- [ ] 7. One week of normal work in tecmo under loose mode; friction fed back to
      261106-standards-legacy-mode or new tickets; Customers row in `docs/adopting.md`.

## Log

- 2026-11-07: filed with the plan. Schedule stays "future" (after stock-vibes and blog); steps 1-3
  can run earlier, they need no tool work.
- 2026-11-07: tools unblock steps 4 and 5: step 4 (loose-mode config, baselines, `check:rules`/`check:packages` by Node path) and step 5 (`vibes-hooks install --runner node`, gates in vibes-hooks.json including `code-rules --staged`) no longer wait on tool work. Still waiting on the owner's answers (plan section 7, renumbered from 6) and on steps 1-3. A permanent exemption's `off` entry still needs a ticket (the embedding runtime points at this onboarding ticket).
- 2026-11-07: Owner: "yes, go ahead with all three. Get it aligned and let's not make
  compromises. This workflow came from tecmo but it's evolved since then and we learned a lot
  from stock-vibes." Decided: devnotes move to the standard layout (not declared in place);
  the commit pass commits everything (replaces "do not commit unless the owner asks"); hooks
  stay for step 5. Steps 1-3 done as repo jobs in tecmo (announced and logged in its daily log):
  commit pass of the live tree (11 commits), then `4a9f400d` skills, `265b19e8` and `f1f34380`
  devnotes moves, `b082cca8` AGENTS.md. Layout mapping: `agents/{board.md,tracks,log}` ->
  `.devnotes/`; `agents/tasks/{open,parked}` -> `tickets/{open,parked}`; `agents/tasks/done/<YYYY-MM>/`
  -> `tickets/closed/` (flat, 584 files, no collisions); `agents/reports` -> `reports/` (proof
  JSON -> `reports/proofs/`); `*-primer.md`, `local-storage.md`, `miners-index.md` -> `primers/`;
  loose research notes and `backlog/` -> `notes/`; roadmaps -> `roadmap/`; retired sessions,
  triage and scratch-cleanup records -> `history/`; vendor docs -> `docs/repo-references/`;
  `agents/AGENTS.md` -> `.devnotes/README.md`. Kept: `projects/<NN>/` without slugs (NN is shared
  with `tools/project-NN` and `.local/research/project-NN`), `scouting-prompt-handoff/` (code
  reads it; tecmo ticket `261107-code-reads-devnotes`). Not rewritten on purpose: frozen JSON
  (span-link policies are sha256'd into provenance, beta manifests, resource files) and four
  project files code reads. Ownership map (103 rows, generated from READMEs and imports) in
  tecmo `docs/code-organization.md`. football-scans' ledger path updated (`ocr_paddle/locks.py`
  default, README, tecmo-resources). Pre-existing reds ticketed in tecmo: local-paths guards
  (`261107-local-paths-guards-red`), region-cards test (`261107-region-cards-test-red`).
- 2026-11-07: command contract ([261107-standards-command-contract](../closed/261107-standards-command-contract.md)) dogfooded on tecmo: agents-doctor run, root AGENTS.md 288 to 149, agents-md findings 8 to 0. Open, as its own repo job (step 8): rename tecmo's deno tasks onto the contract. `check` becomes the gate (fmt check + lint + types + rules); today's types-only `check` becomes `check:ts`; `lint`, `fmt:check` and `lint:py` fold into `check`/`check:py`; `fmt` gains `fmt:ts`/`fmt:py` (ruff); `test` gains `test:ts`; add `check:rules` (code-rules) and `check:packages` (pkg-doctor); update `.githooks/pre-commit`.
- 2026-11-07: tecmo task inventory done (1,025 root tasks: 0 dead, 8 duplicates deleted and callers repointed, 1,017 left; 969 tool-local of which 174 quiet, 23 stale, 17 contract, 10 keep-root, 2 duplicates with no obvious survivor). Policy added: toolchain `references/commands.md` "Scripts and tasks: what earns a name" (a docs policy: a command is documented where its code lives, as a direct ecosystem call, and the root task deleted), with short mentions in agents-doctor (SKILL.md, template) and package-doctor. New code-rules rule `root-scripts` (error, loose-mode aware) fails root scripts/tasks outside the contract that AGENTS.md doesn't list; tecmo shows 996 findings, to be recorded by step 4's baseline. Burndown ticket in tecmo `261107-root-task-burndown` (standard track); step 8's contract rename is folded into it.

- 2026-11-07: owner decided tecmo hooks are non-blocking, same as the standard ("non-blocking for tecmo, same as the standard"). Step 5 installs vibes-hooks and retires the blocking hook.
- 2026-11-07: Deno exit planned in tecmo ([project 55](~/projects/_fun/tecmo-super-bowl/.devnotes/projects/55-deno-exit/README.md); owner: recenter on Vite+, Yarn and uv, Deno only where a package needs WebGPU or a web API Node lacks). Steps 4, 5 and 8 now land on the Yarn/vp side: step 5 first, `vibes-hooks install --runner node` on the Deno gates, non-blocking (owner: "non-blocking for tecmo, same as the standard"), then steps 4 and 8 as `package.json` scripts in tecmo's pass 1 (`261107-deno-exit-1-yarn-root`, open; passes 2-6 parked). Survey: 105 workspaces, 0 `package.json`, 13,933 `Deno.*` refs, 534 Deno test files, 0 WebGPU; only `deno desktop` (player-appearance-review) may keep Deno.
- 2026-11-07: steps 4 and 5 done in tecmo's Deno exit pass 1 (`261107-deno-exit-1-yarn-root`, closed). Step 5: non-blocking vibes-hooks (owner: "non-blocking for tecmo, same as the standard"), first `--runner node` on the Deno gates (3.4s), then reinstalled on the Yarn runner with gate `yarn check` (10.6s). Step 4: `code-rules.json`, `pkg-doctor.json` (5 rules off, each with a reason and a tecmo ticket: `261107-split-dual-language-packages`, `261107-embedding-runtime-own-lock`), baselines code-rules 2,065 in 1,254 files and pkg-doctor 321 in 101 workspaces, `check:rules`/`check:packages` in `yarn check` (as `package.json` scripts, not deno tasks). Not done from step 4: the uv registration `pkg-doctor fix` (no rule filter, moves tests; writes a nameless `[project]` that breaks `uv lock`; report `261107-tecmo-toolchain-deno-exit-yarn-root`), baselined instead; the empty street-smith folders were removed (`rmdir`). Step 8 (contract names) landed with it as the root `package.json` scripts; `deno task` names stay until pass 6.
- 2026-11-07: tecmo Deno exit pass 2 done (`261107-deno-exit-2-vp-fmt-lint`, closed): TS format and lint on Vite+ (`fmt:ts` = `vp check --fix`, `fmt:check` = `vp fmt --check` + ruff, `lint:ts` = `vp lint`, scoped to apps/packages/tools; `check:ts` = `deno check` + `vp check` until pass 5). One reformat commit (1,394 files, +105,537/-86,164, in `.git-blame-ignore-revs`); vp fmt set to deno fmt's defaults, data JSON and fixtures left alone. Lint: oxlint correctness + deno's recommended rules; safe fixes applied, 108 rule-file pairs baselined as `vp-lint.baseline.json` overrides (tecmo `261107-vp-lint-baseline-burndown`). code-rules rebaselined 2,065 -> 2,085, pkg-doctor 319 -> 320. Pass 3 (`261107-deno-exit-3-node-apis`) reopened. Report `261107-tecmo-toolchain-deno-exit-vp-fmt-lint`.
- 2026-11-07: tecmo Deno exit pass 3 (`261107-deno-exit-3-node-apis`, open) in progress, 7 repo jobs landed green (`deno task test` the same 18 failures each time). Codemod `tools/code-quality/src/deno-exit/` (count/apply/verify, typed fixups via TS 5.9's JS API, 16 tests) and helper packages `packages/file-system` (`remove`, `readBytes`, `/errors` predicates) and `packages/subprocess` (`output`, `spawn` with Deno's defaults). Every workspace except the Astro app is codemodded; `Deno.` refs 14,271 -> 5,707 (3,483 of them tests; other 10,815 -> 2,224). Left: Astro app, the by-hand flags (`open`/FsFile, spawned Command, execPath), held-out files, the Python callers. Two incidents where checks ran tools that wrote derived outputs (logged in the tecmo ticket). Report `261107-tecmo-commit-everything-and-shell-deno-exit-3`.
