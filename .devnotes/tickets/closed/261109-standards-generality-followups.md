---
title: "Generality audit follow-ups: flow push default, skills depending on docs/, owner calls"
status: closed
track: standards
created: 2026-11-09
updated: 2026-11-09
---

Non-wording findings from 261109-standards-generality-audit (Opus, 2026-11-09).

## Done when

- [x] `vibes-flow commit --apply` pushes only when the repo opts in (reads its push setting, e.g.
      `publish.push`, or GitHub mode), since pushing is opt-in (`work-loop/references/choices.md`);
      commit-everything's `--no-push` workaround then goes.
- [x] No skill depends on `docs/` (AGENTS.md rule): the 12 links into `docs/adopting.md` point at
      a skill instead, and the `vp-lint.baseline.json` pattern moves into toolchain.
- [x] Owner: pkg-doctor's `py-model-package` kind (vibes-model-specific): keep as an opt-in kind,
      or move to vibes-model.
- [x] Owner: the `hf-cli` skill is named but does not exist: write it, or keep the `hf` CLI wording.
- [x] Owner: a default disk floor, or none (each repo declares one).
- [x] Owner, noted only: `@heygrady` scope, `HEYGRADY_TOKEN`, `~/projects` paths and the Keychain
      service stay owner-level until a non-owner repo adopts the standard.

## Log

- 2026-11-09: filed from the audit's findings.
- 2026-11-09: second box: the adoption steps and loose mode moved from `docs/adopting.md` to `skills/repo-create/references/adopting.md`; the `vp-lint.baseline.json` pattern to `skills/toolchain/references/lint-baseline.md`; the 12 skill links point there (README, github-mode, domains-to-repos, agents-doctor, repo-create, toolchain, sharing, vibes-config, commands). `docs/adopting.md` keeps the intro, package policy and Customers table and links to the skills. Left: `cross-repo` line 146 (`docs/adopting.md`) and its `pkg-doctor docs/links.md` mentions (Opus is in that skill); skills still cite tool docs (`packages/*/docs/*`, pkg-doctor `docs/gh.md`, `docs/dependencies.md`, `docs/links.md`, vibes-config `docs/no-op.md`), a different question (tool docs ship with the tools); diagnostics.md still names vibes-repo's `docs/field-notes.md` as an example in parentheses.
- 2026-11-09: owner calls pending on py-model-package, hf-cli, disk floor; status quo meanwhile (opt-in kind, plain `hf` CLI wording, each repo declares its floor), revisable.
- 2026-11-09: first box (Opus dev agent): `applyPlan` pushes by default only when `vibes.json` opts in, `publish.push: true` or GitHub mode (`publish.prs: true`), unless `publish.remote: "none"` or `publish.push: false`; no `vibes.json`, no push (`pushes()` in flow `features/commit/plan.ts`, no new key). `--no-push` still holds it back. commit-everything steps 3 and 7 drop the `--no-push` workaround. vibes-repo (push and prs true) still pushes.
- 2026-11-09: owner calls. py-model-package: moves to vibes-model ("your call. vibes-model makes sense"), ticket 261109-standards-py-model-package-to-vibes-model. hf: "we should own hf, possibly we want that to live in vibes-model": an hf skill in vibes-model, pointer ticket there. Disk floor: "The 15gb floor I think is wise for all machines and shared by all repos. No repo can operate on a dev machine that is crashing due to a full disk": a default 15 GB floor in disk-upkeep, machine-wide, not per repo (Sonnet).
- 2026-11-09: all done-when boxes ticked. Closed; board row removed.
