---
title: "flow tests inherit the hook's GIT_* environment and rewrite the real repo"
status: closed
track: workflow
created: 2026-11-18
updated: 2026-11-18
---

Found 2026-11-18: committing from a worktree ran the fast tests inside the commit hook, which
exports `GIT_DIR`, `GIT_WORK_TREE` and `GIT_INDEX_FILE`. The `packages/flow` tests spread
`process.env` into their git calls, so the "temp repos" were the real one: the shared repo's
config got `core.bare = true`, a `[user]` section and `extensions.worktreeConfig`, a stray
`feat/a` branch, and junk "chore: init" commits on the working branch. Repaired by hand.

Fix: `packages/flow/tests/git-env.ts` removes every `GIT_*` variable from the test process;
`tests/temp.ts` (every git-running test imports it) and the two test files without it load it.
Regression test `tests/git-env.test.ts`. Proof: with `GIT_DIR`, `GIT_WORK_TREE`, `GIT_INDEX_FILE`
and `GIT_COMMON_DIR` pointing at the real repo, all flow tests pass and the repo's config and
`show-ref` are byte-identical before and after.
