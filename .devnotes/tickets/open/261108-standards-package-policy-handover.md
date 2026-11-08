---
title: Hand package policy and package tools over to vibes-package
status: open
track: standards
created: 2026-11-08
updated: 2026-11-08
---

Owner, 2026-11-08: "We want vibes-repo to offload responsibility for package policy and tools to vibes-package." The new repo is `~/projects/vibes-package` (local, no remote yet). The plan, the order and each move as a repo job are its tickets: start at `~/projects/vibes-package/.devnotes/tickets/open/261108-migration-order.md`. Summary: skills `code-organization`, `split-file`, `test-doctor`, `test-tiers` first; then `pkg-doctor` with `package-create`, `package-doctor`, `cli-feature`; then pointers and the repo template. Nothing moves until the owning tracks are quiet.

vibes-repo's part: wait for quiet, announce each move, remove what moved, fix mentions (`work-loop`, `toolchain`, `adopting.md`), re-point its own links.

## Done when

- [ ] The four migration tickets in vibes-package are closed.
- [ ] vibes-repo has no copy of a moved skill or pkg-doctor and links them from vibes-package.
- [ ] `skills/README.md` and `docs/adopting.md` describe the three standards repos.

## Log

- 2026-11-08: filed. Pointer line added to `skills/README.md` and `docs/adopting.md`; nothing moved.
