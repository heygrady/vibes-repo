---
title: "pkg-doctor: five small fixes from customer reports (rule false positive, link drops comments, hooksPath, gh secrets, 0.x carets)"
status: closed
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

- [x] `yarn-github-scope` false positive: comment and blank lines inside the block list are read past; a glob only in a comment does not count (tests/rules/yarnrc.test.ts).
- [x] `link` drops inline comments: dependency arrays gain or lose only their own lines (`appendArrayItem`, `removeArrayItems` in src/toml.ts), and a source line keeps its trailing comment (tests/links/py-comments.test.ts).
- [x] `core.hooksPath`: the `hooks` rule warns (key `hooksPath`) when a checkout's `core.hooksPath` is set to anything but `.githooks`, naming the postinstall cause (tests/rules/hooks.test.ts). Unset is left quiet, so CI checkouts stay clean.
- [x] `gh secrets`: names every GitHub repo the uv git sources pin and says the clone token needs Contents: read on each (tests/gh/secrets-bin.test.ts). The CI workflow template lives in the text-geometry template repo, not here; its comment still names vibes-repo only.
- [x] 0.x caret pins: owner kept Yarn's native caret. `pkg-doctor links` now marks a pinned TS `@heygrady` package `behind:` too (host read locally, no network), and `pkg-doctor pin --latest [<name>]` re-pins every pinned package (both languages) to its host's newest tag.

## Log

- 2026-11-09: filed in the reports triage; the reports are deleted, these lines carry them.
- 2026-11-09: four of five fixed with tests (Opus dev agent); the 0.x caret policy waits on the owner.
- 2026-11-09: `gh secrets` now names every repo the uv git sources pin (done in pkg-doctor). The CI template comment naming only vibes-repo was not found: text-geometry has no `.github/workflows` and no `VIBES_REPO_GIT_TOKEN` text anywhere in vibes-repo or text-geometry, so no pointer ticket was filed there. If the comment lives in another template (find it with the owner's pointer), correct it then.
- 2026-11-09 (owner question: "does it matter in practice? Usually we want the latest in these cross-linked repos"): the range barely matters day to day, because the lockfile decides what installs; `yarn install` never moves a locked `@heygrady` version, caret or not. Python git sources are exact tags by nature. What matters is the bump: a tool stays put until someone bumps it, and nothing says it is behind. Recommendation (pending owner word): keep Yarn's native caret, no `>=0.1.0 <1` and no exact pins; extend `pkg-doctor links`'s existing "behind" note (links/drift.ts, Python only today) to pinned TS packages; add one bump-all step (`pkg-doctor pin --latest`, both languages) so "get latest of our own tools" is one command. The 7-day age gate stays for third-party packages; `npmPreapprovedPackages: ["@heygrady/*"]` keeps exempting our own (stock-vibes does both today).
- 2026-11-09: caret box done (Opus dev agent): TS drift in `links/drift.ts` (`tsHostOf`: the standard checkout for its own tools, else `~/projects/<repo>` whose workspace has that name; behind is measured against the range's base version), `pinLatest` in `links/ops.ts`, `pin --latest` (`--tag` with it is a usage error); standard tools show in `links` only when behind. Docs: pkg-doctor `docs/run.md`, `docs/links.md`; cross-repo's caret bullet points at `pin --latest`.
- 2026-11-09: all done-when boxes ticked. Closed; board row removed.
