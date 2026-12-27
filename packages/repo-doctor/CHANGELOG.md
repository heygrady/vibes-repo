# @heygrady/repo-doctor

## 0.36.0 (2026-12-27)

### Features

- feat(repo-doctor): validate publish.ciMode and provenance id-token in ci-workflow (f9ab24a)

### Notes

- Dependency bumps: vibes-config 0.8.0

## 0.35.1 (2026-12-26)

### Fixes

- fix(repo-doctor): the yarn cache check types its git call (db6b320)

## 0.35.0 (2026-12-26)

### Features

- feat(repo-doctor): every project's rebuildable folders stay out of time machine (ba804a6)

## 0.34.0 (2026-12-26)

### Features

- feat(repo-doctor): folders with game ROMs can leave for a NAS, and a second uv cache is named (12d4dd1)

### Fixes

- fix(repo-doctor): a plain-word folder name counts as read only beside its parent's (7950991)

## 0.33.1 (2026-12-26)

### Fixes

- fix(repo-doctor): pin --latest takes one release's tags, and a folder's size never fails a check (93603b3)

## 0.33.0 (2026-12-26)

### Features

- feat(repo-doctor): warn of a package every install would compile, and keep the project's size (67a543f)

## 0.32.0 (2026-12-26)

### Features

- feat(repo-doctor): a project over its size lets its longest unused folders go to Drive (39a75f5)

## 0.31.2 (2026-12-26)

### Performance

- perf(repo-doctor): expired folders are filed together, then removed (e685594)

## 0.31.1 (2026-12-25)

### Fixes

- fix(repo-doctor): the storage check passes over a link to a record that is not here (68d2402)

## 0.31.0 (2026-12-25)

### Features

- feat(repo-doctor): the small-files warning sees every file type, and the archive (1a4dce5)

### Performance

- perf(repo-doctor): the storage doctor looks up nothing under a folder that is not there (3ba38b7)

## 0.30.0 (2026-12-25)

### Features

- feat(repo-doctor): expiry files what code names, and idle git worktrees are removed (58b1778)

## 0.29.0 (2026-12-21)

### Features

- feat(repo-doctor): machine checks and prunes what the agent CLIs keep (4eb2921)

## 0.28.1 (2026-12-21)

### Fixes

- fix(repo-doctor): expiry to Drive keeps a folder written in the last two days (e410a87)
- fix(repo-doctor): expiry looks inside container folders and never takes a live lease with it (24253f8)

## 0.28.0 (2026-12-21)

### Features

- feat(repo-doctor): expired folders are saved to Drive and checked before they are deleted (b34cdd2)

## 0.27.0 (2026-12-21)

### Features

- feat(repo-doctor): render the repo's worker relays from the skills package (a4d4542)

## 0.26.0 (2026-12-21)

### Features

- feat(repo-doctor): storage never expires a folder a model registry references (d2d9a14)

### Fixes

- fix(repo-doctor): expired Parquet tables are data, not model weights (049e985)

## 0.25.0 (2026-12-18)

### Features

- feat(repo-doctor): the asset record accepts gdrive:<path> (rclone path on Drive) (a0a5b4e)

## 0.24.0 (2026-12-16)

### Features

- feat(repo-doctor): add storage-small-files warning and storage --init autofix (2abf6db)

## 0.23.0 (2026-12-16)

### Features

- feat(repo-doctor): export expireStorage for downstream flow nudges (8312fc2)
- feat(repo-doctor): detect nested scratch leases and add storage --expire retention (9c963aa)

## 0.22.1 (2026-12-11)

### Fixes

- fix(repo-doctor): pin moves every member and the root overrides with a set (e99f0aa)

## 0.22.0 (2026-12-10)

### Features

- feat(repo-doctor): warn when nothing warms a pr-only ci's caches on main (ddaa30c)

## 0.21.0 (2026-12-10)

### Features

- feat(repo-doctor): warn when ci installs gpu wheels or agent clis (4094b91)

## 0.20.0 (2026-12-06)

### Features

- feat(repo-doctor): pin a Python package in one step, pick compatible tags (ef8a902)

## 0.19.0 (2026-12-06)

### Features

- feat(repo-doctor): py-changed ci warning and app-token rule for GITHUB_TOKEN releases (1da9a99)

## 0.18.0 (2026-12-06)

### Features

- feat(repo-doctor): warn on ci-workflow pr-only, timeout, release-paths and uv-cache (9286b53)

## 0.17.2 (2026-12-05)

### Notes

- Dependency bumps: vibes-config 0.7.0

## 0.17.1 (2026-12-05)

### Fixes

- fix(repo-doctor): add up for external scope deps; exempt file-set secrets from gh secrets (c539fdc)

## 0.17.0 (2026-12-05)

### Features

- feat(repo-doctor): gh protect requires check-test once the release App token is in place (0b85f90)

## 0.16.1 (2026-12-04)

### Fixes

- fix(repo-doctor): see quoted uv source keys when pinning and linking (50d2e14)

## 0.16.0 (2026-12-04)

### Features

- feat(repo-doctor): flag a ci.yml off the shared shape (dbdc88b)

## 0.15.0 (2026-12-04)

### Features

- feat(repo-doctor): flag the old changesets layout (3bcf46f)

## 0.14.0 (2026-12-04)

### Features

- feat(repo-doctor): take --template as a path, URL or owner/repo (31aaf79)

## 0.13.0 (2026-11-22)

### Features

- feat(repo-doctor): flag over-long, expired, over-budget scratch (3ff4f93)

### Notes

- Default scratch leases to three days with a seven-day cap. The storage doctor checks dated
  scratch leases against the cap, supports a family `Max lease` column, and checks nested family
  records and asset budgets independently.

## 0.12.2 (2026-11-21)

### Fixes

- fix(repo-doctor): over-budget message gives usage and the overrun (7ea484d)

## 0.12.1 (2026-11-13)

### Fixes

- fix(repo-doctor): leave unreleased and other repos' checkout skill links alone (e644ef1)

## 0.12.0 (2026-11-13)

### Features

- feat(repo-doctor): warn on absolute or dangling skill links (73c614c)
- feat(repo-doctor): backup scope, storage warns and excludes rebuildable folders from Time Machine (a7cc895)

### Fixes

- fix(repo-doctor): name the real fix for a skill link into another repo (5ec0719)
- fix(repo-doctor): make test temp folders through a helper that removes them (90af7af)
- fix(repo-doctor): make test temp folders through a helper that removes them (ed074ba)

### Notes

- Dependency bumps: vibes-config 0.6.1

## 0.11.1 (2026-11-10)

### Fixes

- fix(repo-doctor): make the published bin run main, not the thin cli (f232f2a)

## 0.11.0 (2026-11-10)

### Features

- feat(repo-doctor): gh doctor drops required checks, checks Actions PRs (ab0b23d)

### Notes

- Dependency bumps: vibes-config 0.6.0

## 0.10.0 (2026-11-09)

### Features

- feat(repo-doctor): gh protect requires CI; auto-merge doctor rows (305ae31)

### Notes

- Dependency bumps: vibes-config 0.5.0

## 0.9.0 (2026-11-09)

### Features

- feat(repo-doctor): brand API, loader and the brand rule (571d5b7)

### Notes

- Dependency bumps: vibes-config 0.4.0

## 0.8.0 (2026-11-09)

### Features

- feat(repo-doctor): read and write the package kind in both manifests (9fc7ef8)

## 0.7.0 (2026-11-09)

### Features

- feat(repo-doctor): age-gate rule; registry exempts routed scopes (71a1c32)

### Notes

- Dependency bumps: vibes-config 0.3.0

## 0.6.0 (2026-11-09)

### Features

- feat(repo-doctor): link hops; what may be committed (97fc652)

## 0.5.0 (2026-11-09)

### Features

- feat(repo-doctor): repo-doctor-missing warning; hints name repo-doctor (7ee90d1)

## 0.4.0 (2026-11-09)

### Features

- feat(repo-doctor): repo rules, check, storage, registry; link TS sets (b49047c)

## 0.3.0 (2026-11-09)

### Notes

- Takes `gh`, `new-repo`, `link`, `pin`, `unlink`, `links` and `rename` from pkg-doctor (PR #31). `pin` pins a host release as a set: a package's workspace siblings from the same host at one tag, refusing (naming both tags) on disagreeing dependents, a batch that splits a set, or a tagged package whose own pins name another tag. `new-repo` accepts `--keep none`, drops the removed app's AGENTS.md text, and its leftover-names report matches the example's prose names.

## 0.2.0 (2026-11-09)

### Features

- feat(repo-doctor): workspaces include a root-named folder such as skills (a504a14)

## 0.1.0 (2026-11-09)

### Features

- feat(repo-doctor): new workspace: registration, toml, workspaces (4829b90)
