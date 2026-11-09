---
title: Loose mode for legacy repos - police new work, baseline the debt
status: closed
track: standards
created: 2026-11-06
updated: 2026-11-07
---

Plan: [03-legacy-mode](../../projects/03-legacy-mode/README.md). Canary:
[261106-adoption-tecmo](../open/261106-adoption-tecmo.md).

## Why

Owner (2026-11-06): "For these kinds of legacy repos where there are many many policy violations
you take the approach of policing new work and defining clearly where the refactor boundaries are.
This might mean focusing policing efforts only on changed files and disabling certain rules on
specific packages or in the entire repo because of compliance issues. We should still be able to
do a normal workflow ..."

tecmo has 562 files over 500 lines and 112 pkg-doctor errors; strict mode would fail every commit
until years of splits land. And code-rules and pkg-doctor cannot see Deno-only workspaces at all
(66 of tecmo's 103 folders), so today they under-report as well as over-fail.

## What we do with it

Small additions to the existing tools, no mode flag (a repo with no baseline and no `off` is
strict, as today):

- **Deno manifests** in code-rules and pkg-doctor: `deno.json` is a TS workspace, registered by
  the root `deno.json` workspace globs, public surface = `deno.json` `exports` (subpaths
  included), entry may be `mod.ts`. Not the parked Deno-first variant.
- **Baseline that only shrinks:** `code-rules baseline --init` writes `code-rules.baseline.json`
  (per file: lines, the import findings); baselined findings are counted, not failed; a file may
  shrink, not grow; new files are on policy; `code-rules baseline` only tightens and the
  `ceiling` never rises (tecmo's `MAX_ENTRIES` guard). A check never writes it. Same in
  `pkg-doctor.json` (workspace + rule pairs).
- **Rules off** in `code-rules.json` / `pkg-doctor.json` `off`: rule, `paths` or `kind` or
  repo-wide, required `reason` and `ticket`; a closed ticket warns.
- **Changed files:** `--changed [<ref>]` and `--staged`; repo-wide rules still run.
- **Output:** new violations as errors, debt on one line (`legacy: N baselined in M files (-k);
  R rules off`).
- **Hooks:** `vibes-hooks install --runner node` for repos without Yarn (scripts call
  `node <vibes-repo>/packages/git-hooks/src/cli.ts`); gates from `vibes-hooks.json` as today.
- **Docs:** `docs/adopting.md` "Legacy repos" section; code-organization's ratchet paragraph
  ([261106-standards-ratcheting-guard-tests](261106-standards-ratcheting-guard-tests.md)) points
  here; work-loop's devnotes reference: a repo may declare its devnotes layout in
  `.devnotes/README.md`.

Order: after [261106-standards-cli-framework](../closed/261106-standards-cli-framework.md) lands (another
agent is rewriting the CLIs; no edits to `packages/*/src` before then).

## Done when

- [x] code-rules and pkg-doctor read Deno workspaces; tecmo's counts match a plain line scan.
- [x] Baseline (`--init`, tighten, ceiling) in code-rules, with tests; pkg-doctor the same.
- [x] `off` with reason and ticket in both, with tests.
- [x] `--changed` and `--staged` in code-rules.
- [x] Debt-on-one-line output in both.
- [x] `vibes-hooks install --runner node`.
- [x] `docs/adopting.md` "Legacy repos"; work-loop devnotes reference on declared layouts.
- [x] Running against tecmo read-only shows 0 errors with its baseline (from a scratch copy of
      the config, nothing written into tecmo).

## Log

- 2026-11-07: filed with the plan; tecmo surveyed read-only (code-rules 505/277 over 10 of 103
  folders, pkg-doctor 112/14, 562 files over 500 by line scan).
- 2026-11-07: built and closed. code-rules and pkg-doctor read Deno workspaces (deno.json alone is a member; `exports` is the public surface); code-rules checks manifest-less folders and skips git-ignored files; `baseline --init`/`baseline` in both (counted not failed, files may shrink not grow, ceiling only down, checks never write); `off` entries need reason and ticket (closed ticket warns); `--changed <ref>`, `--staged`, `--config <file>`; debt on one summary line; `vibes-hooks install --runner node`; docs written; tests 105 -> 142, check and test green. tecmo (read-only, scratch config): code-rules strict 1,438 errors / 671 warnings (was 505/277), loose baseline 2,109 entries in 1,373 paths, check exits 0; pkg-doctor strict 49/151 (was 112/14), 4 `off` entries (64 findings), baseline 136 in 94 workspaces, check exits 0. Count check: 564 over-500 files seen vs 561 tracked under apps/packages/tools plus 3 untracked new ones; the other 10 of the line scan are outside workspaces.
