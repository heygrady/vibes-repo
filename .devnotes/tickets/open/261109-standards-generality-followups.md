---
title: "Generality audit follow-ups: flow push default, skills depending on docs/, owner calls"
status: open
track: standards
created: 2026-11-09
updated: 2026-11-09
---

Non-wording findings from 261109-standards-generality-audit (Opus, 2026-11-09).

## Done when

- [ ] `vibes-flow commit --apply` pushes only when the repo opts in (reads its push setting, e.g.
      `publish.push`, or GitHub mode), since pushing is opt-in (`work-loop/references/choices.md`);
      commit-everything's `--no-push` workaround then goes.
- [ ] No skill depends on `docs/` (AGENTS.md rule): the 12 links into `docs/adopting.md` point at
      a skill instead, and the `vp-lint.baseline.json` pattern moves into toolchain.
- [ ] Owner: pkg-doctor's `py-model-package` kind (vibes-model-specific): keep as an opt-in kind,
      or move to vibes-model.
- [ ] Owner: the `hf-cli` skill is named but does not exist: write it, or keep the `hf` CLI wording.
- [ ] Owner: a default disk floor, or none (each repo declares one).
- [ ] Owner, noted only: `@heygrady` scope, `HEYGRADY_TOKEN`, `~/projects` paths and the Keychain
      service stay owner-level until a non-owner repo adopts the standard.

## Log

- 2026-11-09: filed from the audit's findings.
