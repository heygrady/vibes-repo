---
title: "vibes-flow ceremony from a worktree versions on the branch and dies on an existing tag"
status: open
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
The skills now say plainly that this path does not work (work-loop step 1a and
`references/github-mode.md`); the tool is not fixed.

Framing: missing policy (no documented way to land a second branch's PR) plus a bug (the ceremony
reads `strategy: none` with `prs: true` as not-GitHub-mode).

## Done when

- [ ] In GitHub mode `ceremony` never versions on the branch; CI on `main` versions.
- [ ] From a worktree `ceremony` either lands that worktree's branch or refuses clearly before
      changing any commit or tag.
- [ ] A failed ceremony leaves no local `chore(version)` commits or tags behind, or prints the
      undo.
- [ ] A documented way to land a second branch's PR (a `land` path for a worktree), then the
      "open gap" wording in work-loop comes out.
- [ ] The report is deleted when the above is folded into the skill.

## Log

- 2026-11-13: filed from the report; skills updated to say the gap is open.
