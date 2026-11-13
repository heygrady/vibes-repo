---
title: "vibes-flow ceremony from a worktree versions on the branch and dies on an existing tag"
status: closed
track: workflow
created: 2026-11-13
updated: 2026-11-13
---

A tool gap, from tecmo-super-bowl (report
[261113-vibes-flow-ceremony-in-a-worktree](../../reports/261113-vibes-flow-ceremony-in-a-worktree.md)):
`yarn vibes-flow ceremony --next ...` run from a second worktree, in a repo in GitHub mode
(`publish.strategy: none`, `prs: true`), versioned on the branch (30 local `chore(version)`
commits, 28 local tags) and stopped on an existing tag. The PR did not land. Tags are shared by
every worktree of a repo, so the strays would have broken the main tree's next ceremony too.


Framing: missing policy (no documented way to land a second branch's PR) plus a bug (the ceremony
reads `strategy: none` with `prs: true` as not-GitHub-mode).

## Done when

- [x] In GitHub mode `ceremony` never versions on the branch; CI on `main` versions.
- [x] From a worktree `ceremony` either lands that worktree's branch or refuses clearly before
      changing any commit or tag.
- [x] A failed ceremony leaves no local `chore(version)` commits or tags behind, or prints the
      undo.
- [x] A documented way to land a second branch's PR (a `land` path for a worktree), then the
      "open gap" wording in work-loop comes out.
- [x] The report is deleted when the above is folded into the skill.

## Log

- 2026-11-13: filed from the report; skills updated to say the gap is open.
- 2026-11-13: cause found, not the suspected one. `strategy: none` with `prs: true` IS GitHub mode
  (`githubMode` reads only `publish.prs`; tested). tecmo ran `@heygrady/flow` 0.1.6: a `^0.1.6`
  caret never reaches 0.2+, and 0.1.x had no GitHub mode, so it versioned on the branch (and the
  old publish had no tag preflight). Current flow also cannot `git switch main` from a worktree
  (the main tree holds it), which would have failed the landing's finish. Fixed in
  `packages/flow`: `toMain` (detached `origin/main` in a linked worktree), `openBranch` accepts that
  start, refusals `worktree` (outside GitHub mode, before anything) and `tags-taken` (before the
  announce), `versionOrUndo` (a half-done version step is undone). Tests:
  `tests/features/ceremony/worktree.test.ts`. Skills updated (work-loop, github-mode). Report
  folded and deleted; tecmo bumps its tools with `repo-doctor pin --latest` (its ticket).
