# repo-doctor link left one declaring workspace pinned, and uv lock failed (tecmo, 2026-12-01)

- **Tool:** `yarn repo-doctor link ../football-scans/packages/documents-reader` (cross-repo skill).
- **What happened:** tecmo-super-bowl declares `documents-reader` in four workspaces: `packages/article-corpus`, `packages/chain-model`, `packages/claim-survival` and `tools/scouting-report-mining`.
  - The first run rewrote three of them to the editable path source and left `packages/article-corpus` on the git tag.
  - `uv lock` then failed: "Requirements contain conflicting URLs for package `documents-reader`" (editable path vs git tag).
  - Rerunning with `--to packages/article-corpus` finished the job, and the lock and sync succeeded.
- **Expected:** `link` finds every workspace that declares the package (as `repo-doctor links` does) and rewrites them all before locking. A Python link is all-or-nothing in one uv workspace, because uv refuses mixed sources.
- **Possible cause:** `link` may stop at the first match per scan, or skip a workspace whose `[tool.uv.sources]` comment layout differs. Not verified.

## Same day: `pin` shows both gaps too

- **`pin --latest` misses new tags.** After football-scans published `embeddings@0.3.0` and `block-type-contract@0.3.0`, `yarn repo-doctor pin --latest` printed "every pinned package is at its host's newest tag". It said so again after `git fetch --tags` in `../football-scans`, which listed `embeddings@0.3.0`. Pinning by hand with `pin <name> --tag <tag>` worked.
- **`pin` rewrites only some workspaces.** `pin block-type-contract --tag block-type-contract@0.3.0` rewrote `tools/scouting-report-mining/pyproject.toml` and left `packages/article-corpus/pyproject.toml` at 0.2.0. `uv lock` then failed with conflicting URLs.
- **Sibling tags not handled.** In a uv workspace, the siblings of a git-pinned package resolve at that package's ref. So `pin` should move every sibling the consumer pins from the same host repo (here `scan-pages`, `block-store` and `embeddings`) to one shared tag, or at least warn about the mismatch.
