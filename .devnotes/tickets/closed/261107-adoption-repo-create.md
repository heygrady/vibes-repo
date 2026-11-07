---
title: Bootstrap a fresh repo from the template (pkg-doctor new-repo, repo-create skill)
status: closed
track: adoption
created: 2026-11-07
updated: 2026-11-07
---

Owner (2026-11-07): "I just needed a task to bootstrap a fresh vibes-repo based repo... It should be simple to do that with templates."

## Done when

- [x] `pkg-doctor new-repo <path> --name <name> [--keep ts,py,astro,api,cli-ts,cli-py] [--remote <url>] [--template <repo>] [--dry-run]` in `packages/pkg-doctor` (`src/repo/`, `src/commands/new-repo.ts`, `tests/repo/`): copies text-geometry's tracked files with git archive, renames the root and @scope, drops unkept examples with their root registrations, resets devnotes, changesets, CHANGELOGs and versions, fills AGENTS.md's intro and backup line with "To fill" placeholders, runs git init; installs nothing; lists lines still naming dropped examples or removed scripts.
- [x] Skill [repo-create](../../../skills/repo-create/SKILL.md): the command, then the judgment steps. [docs/adopting.md](../../../docs/adopting.md) "Start a new repo" trimmed to point at it; added to AGENTS.md's skill table. Not added to text-geometry or the customer skill lists: starting a repo is run from vibes-repo.
- [x] Proof: real runs into a scratch dir, keep all (yarn, uv sync, yarn fmt, check, test all green: 19 TS + 19 py tests) and `--keep ts,py` (green after fixing the listed AGENTS.md/README lines, as the skill says). Scratch deleted; text-geometry untouched.

## Log

- 2026-11-07: done, completed. Customer-visible: pkg-doctor gains a `new-repo` command; nothing changes for existing customers.
