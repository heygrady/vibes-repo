---
title: "pkg-doctor links: show a linked package's own links (the second hop)"
status: open
track: standards
created: 2026-11-09
updated: 2026-11-09
---

**Diagnosis:** missing visibility in the cross-repo domain (the repo layer): a linked package's own link is invisible, so a repo can depend on another checkout it does not know about. Split from [261107-standards-transitive-links-and-backends](261107-standards-transitive-links-and-backends.md) per the rubric review (that ticket's body is being coded by another agent and is left as it is; this carries part (a) only). Found in tecmo's span-models: "a linked package's own link (rig-core to vibes-config, into vibes-repo) gets no `cross-repo-link` warning, so the second hop is invisible".

The fix is broad: `pkg-doctor links` and the `cross-repo-link` warning follow a linked package's own links, listed once with the path that led to them, and they stay in the repo-doctor half of the demux ([261108-standards-repo-doctor-split](261108-standards-repo-doctor-split.md)). Part (b) of the original (one Python build backend across linked packages) is a plain bug, not a policy: the original reports vibes-config-py building with hatchling while the rest use `uv_build`, so `uv run --offline` failed until hatchling was cached. Moving vibes-config-py to `uv_build` is the fix; no new rule.

## Done when

- [ ] `pkg-doctor links` / `cross-repo-link` follow a linked package's own links, with a test.
- [ ] The original ticket is closed once its coder finishes: (b) as the one-line backend fix, (a) here.

## Log

- 2026-11-09: filed from the rubric review of 261107-standards-transitive-links-and-backends.
