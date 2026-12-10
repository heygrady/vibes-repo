---
title: "Pointer: tecmo-super-bowl's adoption of the standard (tecmo's tickets hold the work)"
status: open
track: adoption
created: 2026-11-06
updated: 2026-12-04
---

**Diagnosis:** not ours (customer work). Intent kept: tecmo-super-bowl runs on the standard in loose mode, the legacy canary. Steps 1-5 landed from here; steps 6-8 (boundary tickets, the command-contract rename, the week of loose-mode work) are tecmo's own work and live in tecmo's tickets (`261107-root-task-burndown`, the Deno-exit passes, `261107-slow-test-audit`). We do not track or do them from vibes-repo (cross-repo skill, our reach into a consumer repo).

Plan, kept as history: [03-legacy-mode](../../projects/03-legacy-mode/README.md). Tools: [261106-standards-legacy-mode](../closed/261106-standards-legacy-mode.md) (closed). Owner (2026-11-06): "tecmo is pretty well aligned except for some file size issues in the legacy code." Tecmo has since moved to Yarn, Vite+ and uv (Deno exit), so loose mode here is the baseline files, not a Deno layout.

## Done when

- [x] Steps 1-5: skills linked, devnotes moved onto the layout, AGENTS.md merged, loose-mode config and baselines, hooks (all done, see the log).
- [ ] Owner answers the plan's open questions (commits, blocking hook, devnotes layout, Deno, Python deep imports, archive list), or says they are moot after the Deno exit.
- [ ] A Customers row in `docs/adopting.md` (the one vibes-repo-side item left); then close. Steps 6-8 stay in tecmo's tickets.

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
- 2026-11-09: reworked per the rubric review: customer-only steps cut back to a pointer; tecmo's tickets hold steps 6-8.
- 2026-12-04: stays open (backlog close-out, [triage report](../../reports/261204-backlog-triage.md)). Owner asked today: are the plan's open questions moot after the Deno exit, so we add the Customers row in `docs/adopting.md` and close? Owner to decide.
- 2026-12-04: triage 2, size S once the owner answers. Checked: tecmo's own catch-up is postponed by the owner (`261204-vibes-tooling-catch-up` there); `docs/adopting.md` has no tecmo Customers row. Owner to decide: after the Deno exit, are the plan's open questions (commits, blocking hook, devnotes layout, Deno, Python deep imports, archive list) moot, so we add the Customers row and close this pointer? (Asked earlier today, no answer yet.)
- 2026-12-04: the owner's "probably moot" was checked: not moot. Tecmo still runs on Deno (its root `deno.json` drives the `check` task, 80 `deno.json` files in the tree), so the plan's Deno question stands. The pointer waits on tecmo's postponed catch-up ticket, [261204-vibes-tooling-catch-up](/Users/heygrady/projects/_fun/tecmo-super-bowl/.devnotes/tickets/open/261204-vibes-tooling-catch-up.md) (in the tecmo repo).
- 2026-12-10: the Deno exit is done in tecmo (project 55 closed; on `main` via PR #13 once CI is green): no `deno.json` outside `archive/`, `vp check`/`vp test`/`vp build` for all TypeScript, Deno out of CI. The plan's Deno question is answered; the rest of the open questions (commits, blocking hook, devnotes layout, Python deep imports, archive list) still stand.
