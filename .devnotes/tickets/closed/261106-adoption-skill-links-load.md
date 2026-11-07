---
title: Confirm Claude Code and Codex load symlinked skill folders
status: closed
track: adoption
created: 2026-11-06
updated: 2026-11-06
---

Customers get skills as `.agents/skills/<name>` symlinks into vibes-repo, with `.claude/skills`
pointing at `.agents/skills` (stock-vibes already links the whole folder that way and it works).
Not yet seen: per-skill links into another repo being picked up. The bootstrap session could not
check, since skills are listed when a session starts.

## Done when

- [x] A new Claude Code session in football-scans lists `work-loop`, `commit-everything`,
      `code-organization`, `toolchain` (confirmed 2026-11-06; `board-upkeep` too).
- [x] Same in Codex. Replaced: owner scoped other agents out (see log); the "Not Claude?" note in AGENTS.md asks a Codex/agy agent to log whether skills loaded.
- [x] If either fails (n/a: Claude Code works; no adapters by owner decision): the fallback (whole-folder link, or a plugin marketplace) written into
      `docs/adopting.md`.

## Log

- 2026-11-06: filed.
- 2026-11-06: Claude Code confirmed. It loaded the per-skill symlinks from football-scans'
  `.agents/skills/` mid-session (they appeared in the session's skill list). Codex still to check.
- 2026-11-06: closed. Owner (2026-11-06) on other agents: "stay focused on claude for now ... Be aware of codex and agy but stop short of testing them or imagining some kind of accommodations. Presume that the claude standards are the mainline ... do not create a codex adapter or an agy adapter. Out of scope." Done for it: a "Not Claude?" section in AGENTS.md (here and in football-scans) asks a Codex/agy agent to log whether the skills loaded on first open; `docs/adopting.md` says AGENTS.md and `.agents/skills` are the shared conventions, no adapters.
