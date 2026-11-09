---
title: "vibes-flow and vibes-hooks: unhold short form, and an optional commit-msg hook"
status: open
track: standards
created: 2026-11-09
updated: 2026-11-09
---

From the diagnostic reports triaged 2026-11-09.

- **`vibes-flow unhold` matching** (tecmo ceremony): `unhold "ceremony pin-failed"` was refused with `no-hold`; it needed the full hold text, while the refusal's `fix` text (`unhold "<snag>"`) suggests the short form works. Match on a prefix (when unambiguous) or print the open hold texts in the refusal. `packages/flow/src/features/ceremony/hold.ts`.
- **commit-msg hook** (stock-vibes adoption): git-hooks has none, so stock-vibes keeps commitlint in a hand-written `.githooks/commit-msg`. An optional built-in for GitHub-mode repos, where humans commit by hand and versions come from the messages, would remove it.

## Done when

- [ ] `unhold` accepts an unambiguous short form, or the refusal lists the open holds; test beside the existing hold tests.
- [ ] Decide on the commit-msg hook (build it as optional, or leave to the repo and say so in the git-hooks docs).

## Log

- 2026-11-09: filed in the reports triage. The other flow findings in those reports (sameTags ignoring the host repo, relink-only commits counted as unreleased code) were already fixed in `packages/flow/src/features/ceremony/pin.ts`.
