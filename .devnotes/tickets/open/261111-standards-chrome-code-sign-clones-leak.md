---
title: "Agent-launched Google Chrome leaks code_sign_clone folders (88.8 GB)"
status: open
track: standards
created: 2026-11-11
updated: 2026-11-11
---

Producer fix for [261111-standards-machine-disk-burndown](261111-standards-machine-disk-burndown.md)
(report: [261111-machine-disk-survey](../../reports/261111-machine-disk-survey.md)).
`/private/var/folders/.../X/com.google.Chrome.code_sign_clone/` held 40 clones of about 2.2 GB
(88.8 GB), created Nov 2-9. Branded Google Chrome copies its app bundle at each launch and leaks
the copy when it is killed. Only the clone a running Chrome holds open is live
(`lsof -c Google | grep -o 'code_sign_clone\.[A-Za-z0-9]*' | sort -u`).

## Producers found

- The **chrome-devtools MCP**: `~/.claude.json` runs `npx chrome-devtools-mcp@latest` (stdio), which launches branded Chrome per session; tecmo's `packages/local-paths/tool_history.ts` note says relaunches "by the chrome-devtools MCP leave stale clones behind" (tecmo ticket `261025-disk-growth-leaks-and-local-prune`, item 4, 11 clones then).
- tecmo-super-bowl `tools/web-fetch/session.ts` (`puppeteer-real-browser` on real Chrome, profile `.local/cache/pfr-browser-profile`) and its users `tools/pfr-player`: they launch real Chrome on purpose (Cloudflare needs it), so they can leak the same way.
- No `channel: 'chrome'` or `executablePath` in vibes-repo or tecmo source outside those; vibes-repo has no producer of its own.
- tecmo already sweeps stale clones: `packages/local-paths/tool_history.ts` (keeps clones a running Chrome holds). That is the model for the sweep below.

## Change

1. Prefer Chrome for Testing, Chromium or the headless shell over branded Chrome for agent browsing (chrome-devtools MCP `--executable-path` or `--channel`; Playwright's own Chromium); keep branded Chrome only where a site needs it (PFR).
2. Shut down cleanly (close the browser, not kill) at the end of a session or batch.
3. A sweep that keeps the live clone, as in tecmo's `tool_history.ts`, run by `disk-upkeep` as a documented command for the owner (the harness may refuse it).

## Done when

- [ ] The agent browsing setup no longer launches branded Chrome (or the cost is documented per tool).
- [ ] A user-level sweep exists and is named in `disk-upkeep`.
- [ ] `ls .../X/com.google.Chrome.code_sign_clone | wc -l` stays at 0 or 1 after a week of agent sessions.

## Log

- 2026-11-11: filed from the machine disk survey.
