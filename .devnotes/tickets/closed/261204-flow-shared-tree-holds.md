---
title: "flow: shared-tree policy and an optional lease (hold), so one session's dirty files never block another"
status: closed
track: workflow
created: 2026-12-04
updated: 2026-12-04
---

Burndown of [08-git-practices](../../projects/08-git-practices/README.md), first (the worker probe passed). Parent: [261204-workflow-git-practices](../closed/261204-workflow-git-practices.md). Born from the
candidate in the parent's log (a declared path hold) and the owner's call below.

Owner (2026-12-04): "Add some policy there that is very low waste as far as token count or need to
coordinate. The tickets and commit history say what's happening. The fact that a file has other
edits isn't so mysterious and then hints at the protocol to follow from there. Use the system wide
comms as a last resort but do it if you need it to draw attention to the module/feature/package
lock system that you all adopt to make it clear who is actively working and how long the lease is
so it's easy to share. But also that this super formal file locking is just when it helps and
usually not worth worrying about unless there's a system message or something in the logs."

## Why

Sessions hold work uncommitted on purpose (stock-vibes-a3: market-store on a local link), and a
ceremony's `finish` could not switch the tree while another session's files were dirty
(stock-vibes, 2026-12-04). The whole-tree commit pass cannot tell held files from stray ones, and
agents apply a trimmed plan by hand.

## Plan

1. **Policy in work-loop, short.** Someone else's dirty file is normal. Read `vibes-flow status`
   (it names the ticket that claims a path), the tickets and the log; commit only your own paths
   (`--paths`); leave theirs. No coordination needed in the common case.
2. **An optional lease:** `vibes-flow hold --paths <glob> --for <duration> "<why>"`, with a log
   line and a `status` row (who, which paths, when it expires); released or expired; a whole-tree
   `commit --plan` leaves held paths out. Formal locking is for when it helps; most work never
   needs it.
3. **`finish` carries others' dirty or held files across the branch switch** when git allows
   (as `branch` does), instead of refusing.
4. **A scoped `--plan` formats only its own paths** (it runs `yarn fmt` on the whole tree today).
5. **Report gate failures apart.** A scoped plan's gates still run on the whole tree, so other
   sessions' red checks show up as noise in a scoped pass (the worker probe saw code-rules failures
   in packages it did not touch). Report out-of-scope gate failures apart from in-scope ones.
6. **Cross-session messages only as a last resort,** to point at a lease; the tickets, commit
   history and log are the normal channel.

## Done when

Design settled 2026-12-04 on the owner's follow-up: "It might be enough to declare what package
you're actively working on so that the mystery is more easily solved." The lease is a package
declaration (`vibes-flow working`), not a path hold.

- [x] work-loop carries the short policy (step 1) and `vibes-flow status` names the claiming
      ticket for a dirty path, or the declaration for a declared package.
- [x] `working <package> --for <time> "<why>"` writes the log line and the `status` row; a
      whole-tree `--plan` omits the declared package (lockfile too); `--done` or expiry clears it
      (flow tests, temp repo).
- [x] `finish` (and `land`) switch the tree with another session's dirty and declared files
      present, carrying them over, and refuse only when git does (`carry-conflict`, after the
      merge, nothing lost; test).
- [x] A scoped `--plan` formats its paths only, with the hook's formatters (test).
- [x] A scoped pass reports gate failures outside its paths apart from those inside them (test).
- [x] Docs updated: work-loop (SKILL.md and `references/hot-branch.md`), commit-everything,
      `flow/docs/run.md`.

## Log

- 2026-12-04: filed from the owner's call above; first in the new order; the worker probe passed.
- 2026-12-04: built on feat/shared-tree-holds. `vibes-flow working <package>` (a WORKING log
  line, renewable, `--done`, lapses at its time): status shows it beside the package's files, a
  whole-tree plan leaves it out, a GitHub-mode ceremony starts over it. The merge gate no longer
  wants a clean tree; the finish fast-forwards `main` then switches once, carrying files
  (`carry-conflict` only where git refuses). Scoped plans format their own paths and split red
  gate files inside/outside the scope. Not built: path holds (the package is the unit), a ticket
  as the lease (tickets name packages all the time; whole-tree passes must keep committing them).
