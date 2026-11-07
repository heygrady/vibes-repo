---
title: How Python packages are shared across repos
status: parked
track: standards
created: 2026-11-06
updated: 2026-11-06
---

The yarn link equivalent for uv. Candidates: a path source
(`pkg = { path = "../vibes-repo/packages/x", editable = true }`, local and live, but the path is
machine-specific), a git source (`git = "https://github.com/heygrady/<repo>", subdirectory = ...`;
works with private repos through the machine's git credentials, but needs GitHub, which is opt-in),
or a private index. Owner (2026-11-06): "We'll cross that bridge when we come to it."

## Done when

- [ ] Picked when the first shared Python package exists, and written into the toolchain skill.

## Log

- 2026-11-06: parked until needed.
