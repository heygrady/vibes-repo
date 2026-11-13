# commit-everything: vibes-flow plans put uv.lock in the repo group

From football-scans, 2026-11-12 (work-loop step 8; a Haiku commit pass reported it).

- **What happened:** `uv add --package region-model huggingface_hub` changed
  `packages/region-model/pyproject.toml` and `uv.lock`. The vibes-flow plan grouped `uv.lock`
  under `repo`, apart from the region-model commit. The commit-everything skill says a lockfile
  goes with the change that caused it, so the delegate overrode the plan and committed them
  together by hand (football-scans `c903525`).
- **Cost:** small, but a low-effort delegate that follows the plan literally would split a dependency
  change from its lockfile, and the package commit would not reproduce on its own.
- **Proposal:** vibes-flow places `uv.lock` (and `yarn.lock`) in the group of the manifest that
  changed alongside it in the same tree (one changed manifest: its package; several: `repo`).
