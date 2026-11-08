---
repo: vibes-repo (also vibes-model, vibes-package)
skills: work-loop (github-mode), publish, cross-repo, gh-repo
date: 2026-11-08
---

First use of the shared hot PR branch variant on three repos. Snags, all folded in or ticketed:

- github-mode.md had no variant for a shared tree; written (this run). A worktree-first default
  would have fought other agents: another session's commit pass committed my in-progress files
  onto the shared branch within minutes, as the hot-branch rules predict.
- `vibes-publish release` raced GitHub: `gh pr checks --watch` right after a push said "no checks
  reported". Fixed (poll first). It also never tagged or pushed version tags from a PR branch;
  fixed (tags pushed after the merge, `links-guard.ts` refuses links).
- A consumer repo needs `npmScopes` (+ `npmPreapprovedPackages: ["@heygrady/*"]`, the user age
  gate quarantines our fresh versions) in `.yarnrc.yml` before `pkg-doctor pin` can install; the
  `cross-repo` skill does not say so. `pkg-doctor pin @heygrady/<tool>` does handle the standing
  tools (no `links` listing, but the pin works).
- Private cross-repo CI needs two secrets (docs/ci.md in vibes-model); not in `gh-repo` as a
  pattern for uv git sources from a private repo (a git `insteadOf` rewrite with a fine-grained
  token).
- A pinned Python package's `workspace = true` sibling (rig-core -> match-core) is not resolvable
  by a consumer; the consumer pins both. Worth a line in `cross-repo`.
- `gh repo create` was refused by the harness; vibes-package has no remote.
