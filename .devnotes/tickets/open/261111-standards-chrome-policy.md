---
title: "Ephemeral Chrome policy for tests, tools and agents (repo and machine level)"
status: open
track: standards
created: 2026-11-11
updated: 2026-11-11
---

After the big disk items are cleared (owner, 2026-11-11: "once we get those big ticket items
cleared up let's double back and nail down our ephemeral chrome policies and check for
violations and how to fix this at the system and repo level"). Input:
[261111-standards-chrome-code-sign-clones-leak](261111-standards-chrome-code-sign-clones-leak.md)
(the leak, the producers, the hypotheses to validate).

## Given (owner, 2026-11-11)

- **Human-looking tasks keep branded Chrome and their tuned persistent profile.** Scrapers behind
  Cloudflare (tecmo's PFR tools, `pfr-browser-profile`) "need a human-looking browser and won't
  work in a test browser"; a fresh or throwaway profile fails too (2026-11-11: a check on a
  scratch profile looped at the human-verification page). Their fix is graceful shutdown
  (tecmo `tools/web-fetch/chrome.ts`), never a browser swap. Verifying them means the saved
  profile, headed, with the owner present.

## Questions the policy answers

- **Which browser per use.** Tests (Playwright/Vitest browser mode, e2e), repo tools (scrapers,
  fetchers), agent browsing (chrome-devtools MCP and its peers in Codex and agy), and the
  owner's own Chrome. Which may use branded Chrome, and why.
- **Lifecycle.** Profiles (isolated temp profile vs a persistent one, where it lives, its
  `asset.json`), clean shutdown (close in `finally`, signal handlers, bounded kill fallback), and
  what is left on disk after a normal run and after a killed one.
- **Machine level.** The MCP server configs in `~/.claude.json`, Codex and agy; browser
  binaries (where Chrome for Testing or Playwright's browsers are installed, shared across
  repos, as a designated cache); a user-level sweep of stale clones and its schedule.
- **Repo level.** A convention rule or a doctor check for violations (branded `channel:
  'chrome'`, launches with no close path), in the spirit of "no oversensitive alarms".
- **Home.** A skill (or a section of an existing one) and a template for the repos.

## Done when

- [ ] Policy written (a skill or a skill section), with the answers above.
- [ ] Violations listed across football-scans, tecmo-super-bowl, vibes-repo, vibes-model and the
      machine configs, each fixed or ticketed.
- [ ] The machine-level sweep exists and is named in `disk-upkeep`.

## Log

- 2026-11-11: filed; waits for the disk burndown and the leak ticket's validation.
- 2026-11-11: owner rule added under Given: human-looking tasks keep branded Chrome and the tuned profile.
