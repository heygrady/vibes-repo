---
title: "vibes-flow commit --plan: warnings leak onto stdout, and a file lands in two groups"
status: closed
track: workflow
created: 2026-11-09
updated: 2026-11-09
---

**Diagnosis (coordinator, 2026-11-09):** two plain bugs in `vibes-flow commit --plan`, no policy gap. A Haiku commit pass found both:

- (a) A `warning:` line on stdout ahead of the JSON made the plan invalid JSON for `--apply`. The cli-feature skill already says results go to stdout and messages to stderr, so the warning belongs on stderr; the plan stays the only thing on stdout.
- (b) One file, `packages/pkg-doctor/src/finding.ts`, deleted or renamed into repo-doctor in that commit, was listed in two groups (pkg-doctor and repo-doctor). A path should land in exactly one group; for a rename, the group is decided once (the destination's package, or the one that owns the old path for a delete) and the other side is not repeated.

Check the framing first: if the warning comes from a shared helper, fix the stream there so every command is covered, not just `--plan`.

## Done when

- [x] Every `warning:` and other message from `commit --plan` goes to stderr; stdout is the plan JSON alone, and `--apply` accepts it. Test: run the plan with a condition that warns, parse stdout as JSON, and assert the warning is on stderr.
- [x] A deleted or renamed file appears in exactly one group of the plan. Test: a rename across packages (old path in A, new in B) and a delete; assert each path is listed once across all groups.
- [x] No other command in `packages/flow` writes a message to stdout (grep and a test where one does).

## Log

- 2026-11-09: filed from a Haiku commit pass on the repo-doctor passes 6-7 branch.
- 2026-11-09: fixed in `packages/flow`. (a) The warning was already `console.error` in `commit.ts`; the Haiku pass most likely merged the streams (`2>&1`). Made it testable and permanent: `planStreams` (`features/commit/plan-output.ts`) returns stdout (plan JSON alone) and stderr lines, tested in `tests/features/commit/streams.test.ts`. (b) Cause: `groupChanges` added both sides of a rename to the destination's group, so a rename's old path (or a delete) was also listed in its own folder's group when the same path appeared as its own change. Now the pure `groupPaths` lists each path once, a rename's new path in the destination group and its old path in the folder it left; tested. (c) No other message went to a non-result stdout except progress: `finish` and `ceremony` `say` lines and ceremony's progress lines moved to stderr; results stay on stdout.
- 2026-11-09: Closed (completed).
