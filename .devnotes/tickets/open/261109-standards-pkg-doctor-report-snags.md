---
title: "pkg-doctor: five small fixes from customer reports (rule false positive, link drops comments, hooksPath, gh secrets, 0.x carets)"
status: open
track: standards
created: 2026-11-09
updated: 2026-11-09
---

Collected from the 2026-11-07 to 2026-11-09 diagnostic reports (triaged and deleted 2026-11-09). Each is a small, independent fix in `packages/pkg-doctor` (which is moving to vibes-package; do these where the code lives when you pick it up).

- **`yarn-github-scope` false positive** (stock-vibes realign): `src/rules/yarnrc.ts` `preapproved()` reads the `npmPreapprovedPackages` block as consecutive `  - ` lines, so a `#` comment line inside the list ends it and `"@heygrady/*"` after the comment is reported missing. `fix` would add a duplicate. Skip comment lines in the block regex, with a test. stock-vibes worked around it by moving the comment above the key.
- **`link` drops inline comments** (migration toolkit, football-scans block-store and documents): `pkg-doctor link <path> --to <workspace>` rewrites the consumer's `pyproject.toml` and loses every inline comment in the dependency list. Edit only the lines it adds, or use a round-tripping TOML editor.
- **`core.hooksPath` warning** (stock-vibes adoption): a repo whose `postinstall` runs `vp config --hooks` silently takes `core.hooksPath` back on the next `yarn`. A warning for a `core.hooksPath` other than `.githooks` would catch it.
- **`gh secrets` names too few repos** (tecmo first PR): `VIBES_REPO_GIT_TOKEN` covers vibes-repo and vibes-model only, so a consumer pinning a package from another repo (tecmo to football-scans embeddings) gets 403 in `uv sync`. The secrets step and template should name every host repo the links point at.
- **Caret pins on 0.x stall** (stock-vibes realign): `^0.1.0` never reaches 0.3.x, so every tool needed a hand bump. `pin` should write a range that follows minors for 0.x tools, or pkg-doctor should note when a pinned `@heygrady` tool is a minor or more behind.

## Done when

- [ ] Each of the five is fixed with a test, or closed here with a reason.

## Log

- 2026-11-09: filed in the reports triage; the reports are deleted, these lines carry them.
