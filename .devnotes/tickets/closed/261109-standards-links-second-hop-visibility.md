---
title: "pkg-doctor links: show a linked package's own links (the second hop)"
status: closed
track: standards
created: 2026-11-09
updated: 2026-11-09
---

**Diagnosis:** missing visibility in the cross-repo domain (the repo layer): a linked package's own link is invisible, so a repo can depend on another checkout it does not know about. Split from [261107-standards-transitive-links-and-backends](261107-standards-transitive-links-and-backends.md) per the rubric review (that ticket's body is being coded by another agent and is left as it is; this carries part (a) only). Found in tecmo's span-models: "a linked package's own link (rig-core to vibes-config, into vibes-repo) gets no `cross-repo-link` warning, so the second hop is invisible".

The fix is broad: `pkg-doctor links` and the `cross-repo-link` warning follow a linked package's own links, listed once with the path that led to them, and they stay in the repo-doctor half of the demux ([261108-standards-repo-doctor-split](261108-standards-repo-doctor-split.md)). Part (b) of the original (one Python build backend across linked packages) is a plain bug, not a policy: the original reports vibes-config-py building with hatchling while the rest use `uv_build`, so `uv run --offline` failed until hatchling was cached. Moving vibes-config-py to `uv_build` is the fix; no new rule.

## Done when

- [x] `pkg-doctor links` / `cross-repo-link` follow a linked package's own links, with a test.
- [x] The original ticket is closed once its coder finishes: (b) as the one-line backend fix, (a) here.

## Log

- 2026-11-09: filed from the rubric review of 261107-standards-transitive-links-and-backends.
- 2026-11-09: built in repo-doctor (`src/links/hops.ts`, `findHops`; tests `tests/links/hops.test.ts`). `repo-doctor links` prints a `hop` line and `cross-repo-link` warns `hop <name>` for each link in a linked checkout: TS, the host root's `portal:` resolutions the package (and its `tsSiblings` set) installs, not the host's dev tooling; Python, the uv `path` sources outside the host for its runtime deps, in its pyproject or the host root's, through `{ workspace = true }` siblings. Breadth first, each listed once with the path (`via rig-core > match-core`); one the consumer links itself is not listed; links into vibes-repo count (a hop is never standing). Pins are not followed. Docs: repo-doctor `docs/links.md`, toolchain `references/sharing.md`. Run on tecmo, football-scans, stock-vibes: no hops today (tecmo's embeddings -> match-core is linked by tecmo itself; rig-core -> vibes-config is a git pin, not a link). Part (b) checked: vibes-config-py builds with `uv_build`. The original ticket is already in `closed/`, so the second box is ticked.
- 2026-11-09: Closed (completed).
