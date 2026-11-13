# vibes-flow ceremony from a worktree versioned on the branch and died on an existing tag

- **Repo, date:** tecmo-super-bowl, 2026-11-13. Skill: `work-loop` (`references/github-mode.md`), `publish`.
- **What happened:** a Sonnet delegate ran `yarn vibes-flow ceremony --next feat/on-spec-gaps` from
  a second worktree (`../tecmo-super-bowl.on-spec`, branch `feat/on-spec-rebase`, draft PR #2, CI
  green) to land the PR. The ceremony announced, passed check and test, then **versioned on the
  branch**: 30 local `chore(version)` commits and 28 local tags, although the repo is in GitHub
  mode (`vibes.json` `publish.strategy: none`, `prs: true`) where CI on `main` versions. It
  stopped on `git tag -a scouting-block-flow@0.1.0` ("tag already exists"). Nothing was pushed
  and the PR did not land.
- **Expected:** in GitHub mode `ceremony` lands the PR and leaves versioning to CI; from a
  worktree it either works on that worktree's branch or refuses clearly before changing anything.
- **Cleanup done:** branch reset to its origin, the 28 local tags deleted (none were on origin).
  Tags are shared by every worktree of a repo, so stray local tags would have broken the main
  tree's next ceremony.
- **Gaps:** (1) `strategy: none` with `prs: true` may be read as not-GitHub-mode; (2) no documented
  way to land a second branch's PR (there is no `land` command; the work loop says "Nobody merges
  by hand"); (3) a failed ceremony leaves commits and tags behind with no undo; (4) the skills
  still say worktrees are the exception, while a fresh worktree passing check, tests and CI is
  now a portability milestone the owner wants (2026-11-13).
