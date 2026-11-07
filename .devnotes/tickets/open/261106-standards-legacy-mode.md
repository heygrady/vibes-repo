---
title: Loose mode for legacy repos - police new work, baseline the debt
status: open
track: standards
created: 2026-11-06
updated: 2026-11-07
---

Plan: [03-legacy-mode](../../projects/03-legacy-mode/README.md). Canary:
[261106-adoption-tecmo](261106-adoption-tecmo.md).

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

- [ ] code-rules and pkg-doctor read Deno workspaces; tecmo's counts match a plain line scan.
- [ ] Baseline (`--init`, tighten, ceiling) in code-rules, with tests; pkg-doctor the same.
- [ ] `off` with reason and ticket in both, with tests.
- [ ] `--changed` and `--staged` in code-rules.
- [ ] Debt-on-one-line output in both.
- [ ] `vibes-hooks install --runner node`.
- [ ] `docs/adopting.md` "Legacy repos"; work-loop devnotes reference on declared layouts.
- [ ] Running against tecmo read-only shows 0 errors with its baseline (from a scratch copy of
      the config, nothing written into tecmo).

## Log

- 2026-11-07: filed with the plan; tecmo surveyed read-only (code-rules 505/277 over 10 of 103
  folders, pkg-doctor 112/14, 562 files over 500 by line scan).
