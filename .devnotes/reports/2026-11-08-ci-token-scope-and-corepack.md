# tecmo first PR: CI needed corepack and a wider VIBES_REPO_GIT_TOKEN

PR #1 (tecmo). (1) The pkg-doctor ci template lacks `corepack enable` before `actions/setup-node`
with `cache: yarn`; with `packageManager: yarn@4` setup-node dies on global Yarn 1.22. Fixed in tecmo's
ci.yml by hand. (2) `VIBES_REPO_GIT_TOKEN` covers vibes-repo and vibes-model only; a consumer that
pins a package from another repo (tecmo -> football-scans embeddings) gets 403 in `uv sync`. The
`pkg-doctor gh secrets` step/template should name every host repo the links point at.
