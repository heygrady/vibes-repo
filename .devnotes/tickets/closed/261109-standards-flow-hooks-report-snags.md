---
title: "vibes-flow and vibes-hooks: unhold short form, and an optional commit-msg hook"
status: closed
track: standards
created: 2026-11-09
updated: 2026-11-09
---

From the diagnostic reports triaged 2026-11-09.

- **`vibes-flow unhold` matching** (tecmo ceremony): `unhold "ceremony pin-failed"` was refused with `no-hold`; it needed the full hold text, while the refusal's `fix` text (`unhold "<snag>"`) suggests the short form works. Match on a prefix (when unambiguous) or print the open hold texts in the refusal. `packages/flow/src/features/ceremony/hold.ts`.
- **commit-msg hook** (stock-vibes adoption): git-hooks has none, so stock-vibes keeps commitlint in a hand-written `.githooks/commit-msg`. An optional built-in for GitHub-mode repos, where humans commit by hand and versions come from the messages, would remove it.

## Done when

- [x] `unhold` accepts an unambiguous short form, or the refusal lists the open holds; test beside the existing hold tests.
- [x] Decide on the commit-msg hook (build it as optional, or leave to the repo and say so in the git-hooks docs).

## Log

- 2026-11-09: filed in the reports triage. The other flow findings in those reports (sameTags ignoring the host repo, relink-only commits counted as unreleased code) were already fixed in `packages/flow/src/features/ceremony/pin.ts`.
- 2026-11-09 (Opus dev agent), both test-first:
  - `unhold` takes the snag text or an unambiguous start of it (case ignored) and clears the full text. If no hold matches, or more than one does, it refuses `no-hold` and lists the open holds (`features/ceremony/hold.ts`; tests in `tests/features/finish/finish.test.ts`).
  - The commit-msg hook is built as an opt-in in `vibes-hooks.json`:
    - `"commitMsg": true` is the built-in check: a conventional header (publish's `parseCommit`), a known type, at most 72 characters. Messages git writes itself (merge, revert, fixup) pass.
    - `{ "command": "yarn commitlint --edit" }` runs the repo's own linter instead.
    - Either one blocks a bad message. `install` writes `.githooks/commit-msg` only when the repo opts in.
    - Added a row to work-loop `references/choices.md` (opt-ins), and a line to toolchain `references/hooks-and-versions.md`.
  - Close when the board agrees. stock-vibes can then replace `.vite-hooks/commit-msg` with `"commitMsg": { "command": "yarn commitlint --edit" }` once it is on the next git-hooks release; that is its own repo's ticket.
- 2026-11-09: all done-when boxes ticked. Closed; board row removed.
