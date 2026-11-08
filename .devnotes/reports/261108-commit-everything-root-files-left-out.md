# commit-everything: root files left out of the plan

- Repo: football-scans, hot branch `feat/models-and-feeds`, 2026-11-08 about 2:20 PM.
- Skill: `commit-everything`, run by a Haiku commit pass (default effort).
- What happened: the plan grouped the dirty tree by package and left out two root files,
  `uv.lock` (the editable rig-core bump to 0.3.0) and `vibes-hooks.json` (the new
  `protectedBranches` key). The pass noticed and committed them by hand as `chore(repo)`
  (b20a643). Nothing was lost.
- Expected: root files belong to the `repo` scope (AGENTS.md: "`repo` for root config"), and the
  plan covers the whole tree. A file that matches no package goes in a `repo` commit, never off
  the plan.
- Owner (2026-11-08): "might be a race. Or, it goofed. It should not normally leave those out."
- Likely cause, not verified: the plan is built from package folders, so root files have no
  bucket. A race is less likely: both files were dirty before the pass started (the lock came from
  the rig-core bump earlier that hour).
- Proposed fix: in the skill's plan step, add a final "root and unowned paths -> `repo` scope"
  bucket, and end the pass with `git status --porcelain` empty (or every remaining path named as
  another agent's in-flight file).
