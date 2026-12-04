---
title: "flow: recognise its own done commit by a trailer, not by subject text"
status: open
track: workflow
created: 2026-12-04
updated: 2026-12-04
---

Burndown of [08-git-practices](../../projects/08-git-practices/README.md), after
[261203-flow-commit-cross-package-moves](261203-flow-commit-cross-package-moves.md). Parent:
[261204-workflow-git-practices](261204-workflow-git-practices.md).

## Why

`vibes-flow` finds its own done commit (the one that carries the `RELEASE CEREMONY done` line into
the PR, `packages/flow/src/features/finish/done-commit.ts`) by its subject text. A long branch name
pushed that subject past the commit check's 72-character header limit (`HEADER_MAX` in
`packages/publish/src/commits.ts`, `messageProblems`) and broke the match: stock-vibes PR #133,
2026-12-04. Flow 0.16.0 (20b3685) is the stopgap: it drops the branch name from the subject and
matches two subject forms. A subject is for people; matching on it will break again whenever it
changes.

## Plan

1. Mark flow's own commits with a trailer, e.g. `Vibes-Flow: done <branch>`, and match that, any
   subject. The announce, done and revert commits all carry one; the old subject forms stay
   recognised for history. Test: a done commit with an arbitrary subject is found; a long branch
   name needs no special case.
2. Decide: raise the shared commit check's header limit from 72 to 100 (commitlint
   config-conventional's default; stock-vibes was on 100 until it dropped commitlint). The
   trailer fix does not depend on it.

## Done when

- [ ] flow writes the trailer on its own commits and finds the done commit by it, any subject (test).
- [ ] The old subject forms still match (test).
- [x] Owner decides the header limit: 100 (2026-12-04).
- [ ] `HEADER_MAX` is 100 and the docs say so.

## Log

- 2026-12-04: filed from stock-vibes PR #133 (owner asked for it to sit in the git-practices burndown). Fixed for now in flow 0.16.0 by 20b3685.
- 2026-12-04: Owner to decide: raise the header limit from 72 to 100?
- 2026-12-04: Owner: "Yes": the header limit goes to 100.
