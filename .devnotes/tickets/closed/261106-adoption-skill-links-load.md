---
title: Confirm Claude Code and Codex load symlinked skill folders
status: open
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
- [ ] Same in Codex.
- [ ] If either fails: the fallback (whole-folder link, or a plugin marketplace) written into
      `docs/adopting.md`.

## Log

- 2026-11-06: filed.
- 2026-11-06: Claude Code confirmed. It loaded the per-skill symlinks from football-scans'
  `.agents/skills/` mid-session (they appeared in the session's skill list). Codex still to check.
