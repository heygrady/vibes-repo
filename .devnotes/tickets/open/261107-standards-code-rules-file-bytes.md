---
title: code-rules rule for files over a byte limit
status: open
track: standards
created: 2026-11-07
updated: 2026-11-07
---

stock-vibes kept a 1 MB limit on staged files so a dataset or binary never lands in git. Adopting vibes-repo, it became a shell gate in its `vibes-hooks.json`. That belongs in code-rules: one rule, `file-bytes`, for files over a byte limit (default 1 MB, configurable), so CI catches what a skipped hook missed. Exemptions: lockfiles and `.yarn/releases`, plus a config list. Related: the operator-folder and storage rules in the toolchain skill's `references/storage.md`.

## Done when

- [ ] code-rules reports tracked files over the limit, with the limit and exemptions in its config.
- [ ] Lockfiles and `.yarn/releases` are exempt by default; tests cover limit, exemption and a git-ignored file.
- [ ] `docs/rules.md` in code-rules and the AGENTS.md policy mention it.
- [ ] stock-vibes drops its shell gate ([adoption ticket](261106-adoption-stock-vibes.md)).

## Log

- 2026-11-07: filed from the stock-vibes adoption.
