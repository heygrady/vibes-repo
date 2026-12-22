# Machine disk survey

This reference owns the read-only machine disk survey format and inspection order for
`disk-upkeep`. It exists so every disk survey produces a consistent, comparable TSV without
counting shared caches as one repo's cruft, and teaches what to measure and in what order.

- **Disk-warning burndown path:** read [SKILL.md](../SKILL.md) when acting on survey findings.
- **Machine leaks in `/private/var/folders`:** read [machine-leaks.md](machine-leaks.md) when
  `du` is far below `df` or when sweeping Chrome code-sign clones and `$TMPDIR` test leaks.
- **Agent-CLI state:** read [agent-cli-state.md](agent-cli-state.md) when inspecting or pruning
  `~/.codex`, `~/.claude/projects`, or `~/.gemini/antigravity-cli`.

## Survey format and order

A survey is read-only: the one `du` call plus a TSV of `repo, path, unique size, designation,
suggested, rebuild cost, shared by, owner/track, newest file, note`. A cache shared by several
repos gets one row naming them all, never ranked as one repo's cruft.

Check in this order:

1. **Leaks first:** `/private/var/folders/<..>/{T,X,C}` (`$TMPDIR` is `T`).
2. **Repo and user caches:** each repo's `.local/` and its subfolders, `~/.cache`,
   `~/Library/Caches`, `~/.npm`, `~/.yarn/berry` (package caches: prune with their own command).
3. **Agents' temp files** ([agent-temp.md](agent-temp.md)): `/private/tmp/claude-<uid>`, a row per
   session folder over 200 MB. Never skip it: nothing else reports it. Then **agent-CLI state**
   ([agent-cli-state.md](agent-cli-state.md)).
4. **Owner's apps and games:** `~/Library/Application Support`, Claude Desktop's VM image. These
   are not burndown items ("low quality fixes", owner, 2026-11-11): note their size in the survey,
   propose nothing.
