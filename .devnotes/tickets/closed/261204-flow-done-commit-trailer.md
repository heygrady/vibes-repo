---
title: "flow: recognise its own done commit by a trailer, not by subject text"
status: closed
track: workflow
created: 2026-12-04
updated: 2026-12-04
---

Burndown of [08-git-practices](../../projects/08-git-practices/README.md), after
[261203-flow-commit-cross-package-moves](261203-flow-commit-cross-package-moves.md). Parent:
[261204-workflow-git-practices](../closed/261204-workflow-git-practices.md).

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

- [x] flow writes the trailer on its own commits and finds the done commit by it, any subject (test).
- [x] The old subject forms still match (test).
- [x] Owner decides the header limit: 100 (2026-12-04).
- [x] `HEADER_MAX` is 100 and the docs say so.
- [x] Widened (owner: "Agreed", 2026-12-04): `vibes-flow branch` commits its BRANCH OPEN line
  alone (`docs(devnotes): open <branch>`, `Vibes-Flow: open <branch>`) and pushes it with the
  branch; with other sessions' lines dirty in the day file only flow's line is committed (test).
- [x] `commit --plan` keeps stdout for the plan JSON alone (test).

## Log

- 2026-12-04: filed from stock-vibes PR #133 (owner asked for it to sit in the git-practices burndown). Fixed for now in flow 0.16.0 by 20b3685.
- 2026-12-04: Owner to decide: raise the header limit from 72 to 100?
- 2026-12-04: Owner: "Yes": the header limit goes to 100.
- 2026-12-04: Done on feat/flow-own-commits. Flow's own log lines (open, announce, done) are committed at once by one path, `commitOwnLine` (`packages/flow/src/features/ceremony/own-commit.ts`), each marked `Vibes-Flow: <kind> <branch>`; the revert carries `revert-done`. `isDoneCommit` matches the trailer, then the three older subjects. A dirty day file: flow commits HEAD's copy plus its own line (built in a private index) and leaves other sessions' lines uncommitted in the working tree, since committing the whole file would sweep someone else's half-written lines into flow's commit and out of their own pass. `HEADER_MAX` 100 in publish, git-hooks, flow and the docs and skills. The `--plan` stdout text did not reproduce (0.16.1 in vibes-repo-example, scoped, gave clean JSON; every gate child's output is captured); the delegate most likely merged the streams, as in 261109. `stdoutToStderr` now guards the plan anyway: anything written to stdout in-process while the plan is made goes to stderr.
