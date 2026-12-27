# @heygrady/flow

## 0.27.15 (2026-12-27)

### Notes

- Dependency bumps: git-hooks 0.14.2, publish 0.16.0, repo-doctor 0.36.0, vibes-config 0.8.0

## 0.27.14 (2026-12-26)

### Notes

- Dependency bumps: git-hooks 0.14.1, publish 0.15.24, repo-doctor 0.35.1

## 0.27.13 (2026-12-26)

### Notes

- Dependency bumps: git-hooks 0.14.0, publish 0.15.23, repo-doctor 0.35.0

## 0.27.12 (2026-12-26)

### Performance

- perf(store): a pack's index is read once, and a test no longer reads this Mac's free space (5a408cd)

## 0.27.11 (2026-12-26)

### Notes

- Dependency bumps: git-hooks 0.13.2, publish 0.15.22, repo-doctor 0.34.0

## 0.27.10 (2026-12-26)

### Notes

- Dependency bumps: git-hooks 0.13.1, publish 0.15.21, repo-doctor 0.33.1

## 0.27.9 (2026-12-26)

### Notes

- Dependency bumps: git-hooks 0.13.0, publish 0.15.20, repo-doctor 0.33.0

## 0.27.8 (2026-12-26)

### Notes

- Dependency bumps: git-hooks 0.12.18, publish 0.15.19, repo-doctor 0.32.0

## 0.27.7 (2026-12-26)

### Notes

- Dependency bumps: git-hooks 0.12.17, publish 0.15.18, repo-doctor 0.31.2

## 0.27.6 (2026-12-25)

### Notes

- Dependency bumps: git-hooks 0.12.16, publish 0.15.17, repo-doctor 0.31.1

## 0.27.5 (2026-12-25)

### Notes

- Dependency bumps: git-hooks 0.12.15, publish 0.15.16, repo-doctor 0.31.0

## 0.27.4 (2026-12-25)

### Notes

- Dependency bumps: git-hooks 0.12.14, publish 0.15.15, repo-doctor 0.30.0

## 0.27.3 (2026-12-21)

### Notes

- Dependency bumps: git-hooks 0.12.13, publish 0.15.14, repo-doctor 0.29.0

## 0.27.2 (2026-12-21)

### Notes

- Dependency bumps: git-hooks 0.12.12, publish 0.15.13, repo-doctor 0.28.1

## 0.27.1 (2026-12-21)

### Notes

- Dependency bumps: git-hooks 0.12.11, publish 0.15.12, repo-doctor 0.28.0

## 0.27.0 (2026-12-21)

### Features

- feat(flow): commit --plan names each gate and stops one at its limit (263ca29)

### Notes

- Dependency bumps: git-hooks 0.12.10, publish 0.15.11, repo-doctor 0.27.0

## 0.26.4 (2026-12-21)

### Notes

- Dependency bumps: git-hooks 0.12.9, publish 0.15.10, repo-doctor 0.26.0

## 0.26.3 (2026-12-21)

### Fixes

- fix(flow): a ceremony clears a leftover record whose PR already merged (0615f84)

## 0.26.2 (2026-12-18)

### Notes

- Dependency bumps: git-hooks 0.12.8, publish 0.15.9, repo-doctor 0.25.0

## 0.26.1 (2026-12-16)

### Notes

- Dependency bumps: git-hooks 0.12.7, publish 0.15.8, repo-doctor 0.24.0

## 0.26.0 (2026-12-16)

### Features

- feat(flow): add non-blocking expired-scratch nudge at finish (9d36837)

### Notes

- Dependency bumps: git-hooks 0.12.6, publish 0.15.7, repo-doctor 0.23.0

## 0.25.1 (2026-12-15)

### Fixes

- fix(git-hooks): a red test gate names its failing tests first (f8113a8)

### Notes

- Dependency bumps: git-hooks 0.12.5

## 0.25.0 (2026-12-11)

### Features

- feat(flow): open-elsewhere lists unlanded hot branches by their open commit (322f043)
- feat(flow): branch refuses on main while another hot branch is open (--force overrides) (d9990cf)

### Notes

- Dependency bumps: git-hooks 0.12.4, publish 0.15.6, repo-doctor 0.22.1

## 0.24.7 (2026-12-10)

### Notes

- Dependency bumps: git-hooks 0.12.3, publish 0.15.5, repo-doctor 0.22.0

## 0.24.6 (2026-12-10)

### Fixes

- fix(flow): the gate's whole output goes to a log the refusal names; quotes skip node warnings (576159a)

## 0.24.5 (2026-12-10)

### Notes

- Dependency bumps: git-hooks 0.12.2, publish 0.15.4, repo-doctor 0.21.0

## 0.24.4 (2026-12-06)

### Fixes

- fix(flow): resume a red-CI ceremony without done-line churn (613cbae)

## 0.24.3 (2026-12-06)

### Notes

- Dependency bumps: git-hooks 0.12.1, publish 0.15.3, repo-doctor 0.20.0

## 0.24.2 (2026-12-06)

### Notes

- Dependency bumps: git-hooks 0.12.0, publish 0.15.2, repo-doctor 0.19.0

## 0.24.1 (2026-12-06)

### Fixes

- fix(flow): commit the done line before the ceremony's one push in every mode (e1a2beb)

### Performance

- perf(flow): memoize fixed git facts per run and read the branch once (3bb6985)

### Notes

- Dependency bumps: git-hooks 0.11.2, publish 0.15.1

## 0.24.0 (2026-12-06)

### Features

- feat(flow): let waitSettled take a pauseSeconds for tests (9629420)

## 0.23.0 (2026-12-06)

### Features

- feat(flow): version the GitHub ceremony on its PR branch and push once (70cb5c9)

### Notes

- Dependency bumps: git-hooks 0.11.1, publish 0.15.0, repo-doctor 0.18.0

## 0.22.0 (2026-12-05)

### Features

- feat(flow): the commit plan records its slow tests for the hooks (33b638d)

### Notes

- Dependency bumps: git-hooks 0.11.0

## 0.21.0 (2026-12-05)

### Features

- feat(flow): the ceremony goes through by default; the checkpoint is opt-in (4cd22e9)

### Notes

- Dependency bumps: git-hooks 0.10.3, publish 0.14.2, repo-doctor 0.17.2, vibes-config 0.7.0

## 0.20.1 (2026-12-05)

### Fixes

- fix(flow): wait for the required check on the done commit before merging (6b6fbce)

### Notes

- Dependency bumps: git-hooks 0.10.2, publish 0.14.1, repo-doctor 0.17.1

## 0.20.0 (2026-12-05)

### Features

- feat(flow): land waits for the version PR's checks before merging it (2367112)

### Notes

- Dependency bumps: git-hooks 0.10.1, publish 0.14.0, repo-doctor 0.17.0

## 0.19.0 (2026-12-05)

### Features

- feat(flow): local-only mode for branch, ceremony and finish (publish.remote none) (b8fcee3)

### Fixes

- fix(flow): a GitHub-mode repo with no remote refuses, never merges main locally (e9fea0e)

## 0.18.0 (2026-12-05)

### Features

- feat(flow): keep a cross-package rename in one commit and list ignore-hidden folders (db94185)

## 0.17.0 (2026-12-04)

### Features

- feat(flow): commit flow's own log lines alone, marked by a Vibes-Flow trailer (14840fd)

### Notes

- Dependency bumps: git-hooks 0.10.0, publish 0.13.0

## 0.16.1 (2026-12-04)

### Notes

- Dependency bumps: git-hooks 0.9.2, publish 0.12.1, repo-doctor 0.16.1

## 0.16.0 (2026-12-04)

### Features

- feat(flow): declare work in a package; finish carries others' files (385d19a)

### Fixes

- fix(flow): read declarations at status's own clock, pinned in tests (211ab33)
- fix(flow): keep the done commit's subject within 72 characters (20b3685)

## 0.15.0 (2026-12-04)

### Features

- feat(flow): scoped commit plans with --paths and --paths-from (305349d)

## 0.14.1 (2026-12-04)

### Notes

- Dependency bumps: git-hooks 0.9.1, publish 0.12.0, repo-doctor 0.16.0

## 0.14.0 (2026-12-04)

### Features

- feat(flow): check commit messages' scopes like the hook (4da6006)

### Notes

- Dependency bumps: git-hooks 0.9.0, publish 0.11.0

## 0.13.0 (2026-12-04)

### Features

- feat(flow): seed the hook's gate cache, list pending versions on the PR (f114a52)

### Notes

- Dependency bumps: git-hooks 0.8.0, publish 0.10.0, repo-doctor 0.15.0

## 0.12.0 (2026-12-04)

### Features

- feat(flow): a ceremony lock that commit, branch and ceremony respect (8ed7232)

## 0.11.4 (2026-12-04)

### Fixes

- fix(flow): lowercase the done-line commit subjects for subject-case (e226c5d)

## 0.11.3 (2026-12-04)

### Fixes

- fix(flow): wait for GitHub to settle after the done-line push (a11e897)
- fix(flow): wait for GitHub's mergeability after the done-line push (f222efb)
- fix(flow): commit the done line on the branch before the merge (f33b273)

## 0.11.2 (2026-12-04)

### Notes

- Dependency bumps: publish 0.9.6, repo-doctor 0.14.0

## 0.11.1 (2026-12-04)

### Fixes

- fix(flow): lockfiles ride with their manifest; flag deletion-only groups (58ab289)

## 0.11.0 (2026-12-04)

### Features

- feat(flow): per-person day logs, and vibes-flow board (22cc20e)

## 0.10.6 (2026-11-22)

### Notes

- Dependency bumps: publish 0.9.5, repo-doctor 0.13.0

## 0.10.5 (2026-11-21)

### Notes

- Dependency bumps: publish 0.9.4, repo-doctor 0.12.2

## 0.10.4 (2026-11-18)

### Fixes

- fix(flow): scrub GIT_* from the tests so a hook run cannot touch the real repo (6bc40f6)

## 0.10.3 (2026-11-13)

### Notes

- Dependency bumps: publish 0.9.3, repo-doctor 0.12.1

## 0.10.2 (2026-11-13)

### Fixes

- fix(flow): land a branch from a linked worktree and undo a failed version step (0509f37)
- fix(repo): add the per-package test temp helper files (3c8b60d)
- fix(flow): remove the PR body folder in a finally, and clean fixture temp folders (cfbee51)

### Notes

- Dependency bumps: publish 0.9.2, repo-doctor 0.12.0, vibes-config 0.6.1

## 0.10.1 (2026-11-10)

### Fixes

- fix(flow): refuse a draft PR in land and the ceremony (2e7895d)

### Notes

- Dependency bumps: publish 0.9.1, repo-doctor 0.11.1

## 0.10.0 (2026-11-10)

### Features

- feat(flow): add the land command and drop auto-merge arming (b44ef3a)

### Notes

- Dependency bumps: publish 0.9.0, repo-doctor 0.11.0, vibes-config 0.6.0

## 0.9.0 (2026-11-09)

### Features

- feat(flow): ceremony arms GitHub auto-merge; finish lands the merge (b3d360a)

### Notes

- Dependency bumps: publish 0.8.1, repo-doctor 0.10.0, vibes-config 0.5.0

## 0.8.7 (2026-11-09)

### Notes

- Dependency bumps: publish 0.8.0, repo-doctor 0.9.0, vibes-config 0.4.0

## 0.8.6 (2026-11-09)

### Notes

- Dependency bumps: publish 0.7.1, repo-doctor 0.8.0

## 0.8.5 (2026-11-09)

### Notes

- Dependency bumps: publish 0.7.0, repo-doctor 0.7.0, vibes-config 0.3.0

## 0.8.4 (2026-11-09)

### Notes

- Dependency bumps: publish 0.6.0

## 0.8.3 (2026-11-09)

### Fixes

- fix(flow): finish hints name repo-doctor links and pin (30f5414)

## 0.8.2 (2026-11-09)

### Fixes

- fix(flow): commit --plan stdout is the plan; each path in one group (0fecfa7)

## 0.8.1 (2026-11-09)

### Notes

- Imports links and pins from repo-doctor instead of pkg-doctor (PR #31); a ceremony's pin refuses a batch that splits a host's release set.

## 0.8.0 (2026-11-09)

### Features

- feat(flow): commit plan warns about slow tests; ceremony shell helpers (c7a9a28)

## 0.7.0 (2026-11-09)

### Features

- feat(flow): commit groups: a skill's own scope, the skills package (d64a848)

## 0.6.0 (2026-11-09)

### Features

- feat(flow): depend on repo-doctor for the commit groups (69c3e85)

## 0.5.0 (2026-11-09)

### Features

- feat(flow): ceremony stops at a ready-to-merge checkpoint (de3572b)

## 0.4.0 (2026-11-09)

### Features

- feat(flow): unhold short form; claims name the owning ticket (5640ebf)

## 0.3.0 (2026-11-09)

### Features

- feat(flow): --message and --check on commit; refuse a dirty ceremony (69bf630)

## 0.2.0 (2026-11-09)

### Features

- feat(flow): commit pushes only when the repo opts in (17f91ac)

## 0.1.6 (2026-11-08)

### Fixes

- fix(flow): version after the gate and keep the same-tag rule within one host repo (ec5fefb)

## 0.1.5 (2026-11-08)

### Fixes

- fix(flow): release-first guard ignores the upstream's own pin and relink edits (055aec9)

## 0.1.4 (2026-11-08)

### Fixes

- fix(flow): a resumed ceremony pins again at the newest tag and refuses early when the upstream is unreleased (9314b76)

## 0.1.3 (2026-11-08)

### Fixes

- fix(flow): ceremony pins every link in one batch with one install per language (21c7d3a)

## 0.1.2 (2026-11-08)

### Fixes

- fix(flow): readable slug refusal, allow dots (925ebe8)

## 0.1.1 (2026-11-08)

### Fixes

- fix(flow): pin standing links in GitHub mode; wait for checks on the PR's current head (eef5348)

## 0.1.0 (2026-11-08)

### Features

- feat(flow): the ceremony versions by default; --no-version skips (3c66516)
- feat(flow): make the ceremony's version step opt-in with --version (7ed1ffa)
- feat(flow): ceremony, commit plan and apply (7f0a9fe)
- feat(flow): branch, finish, hold, unhold and log close; stale branches in status (83f847d)
- feat(flow): list a hot link once in status (187595f)
- feat(flow): vibes-flow package with the log parser and a read-only status (a5c4f88)
