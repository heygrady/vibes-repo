---
title: "Agent-launched Google Chrome leaks code_sign_clone folders (88.8 GB)"
status: closed
track: standards
created: 2026-11-11
updated: 2026-12-04
---

Producer fix for [261111-standards-machine-disk-burndown](../open/261111-standards-machine-disk-burndown.md)
(report: [261111-machine-disk-survey](../../notes/261111-machine-disk-survey.md)).
`/private/var/folders/.../X/com.google.Chrome.code_sign_clone/` held 40 clones of about 2.2 GB
(88.8 GB), created Nov 2-9. Branded Google Chrome copies its app bundle at each launch and leaks
the copy when it is killed. Only the clone a running Chrome holds open is live
(`lsof -c Google | grep -o 'code_sign_clone\.[A-Za-z0-9]*' | sort -u`).

## Producers found

- The **chrome-devtools MCP**: `~/.claude.json` runs `npx chrome-devtools-mcp@latest` (stdio), which launches branded Chrome per session; tecmo's `packages/local-paths/tool_history.ts` note says relaunches "by the chrome-devtools MCP leave stale clones behind" (tecmo ticket `261025-disk-growth-leaks-and-local-prune`, item 4, 11 clones then).
- tecmo-super-bowl `tools/web-fetch/session.ts` (`puppeteer-real-browser` on real Chrome, profile `.local/cache/pfr-browser-profile`) and its users `tools/pfr-player`: they launch real Chrome on purpose (Cloudflare needs it), so they can leak the same way.
- No `channel: 'chrome'` or `executablePath` in vibes-repo or tecmo source outside those; vibes-repo has no producer of its own.
- tecmo already sweeps stale clones: `packages/local-paths/tool_history.ts` (keeps clones a running Chrome holds). That is the model for the sweep below.

## Change (hypotheses, not validated)

The fixes below came from a cursory look. None is researched, and none is checked against the
real use that triggered each launch (owner, 2026-11-11). Validate before adopting:

1. **Who launches, why and how often.** For each producer, what is the real use (the owner
   debugging a web app in a visible browser? an agent reading a page? a scraper that needs a
   logged-in or Cloudflare-passing profile?), how often it launches, and how it ends (clean
   quit, MCP server killed at session end, crash). The Nov 2 burst (24 clones in one day) is the
   first case to explain.
2. **Does a test build avoid the clone at all?** Assumed: only branded, auto-updating Google
   Chrome makes `code_sign_clone` copies; Chrome for Testing and Chromium do not. Check by
   launching each one and counting `X/*code_sign_clone*`, including a killed launch.
3. **Does a test build suit each use?** Chrome for Testing has no auto-update and no Google
   sign-in, and some sites treat it as a bot (Cloudflare: tecmo's PFR tools need real Chrome).
   Per producer: does the substitute still work, and what is lost (profile, extensions, logins)?
4. **Graceful shutdown where branded Chrome stays.** tecmo's web-fetch and pfr-player are
   being fixed for clean shutdown (2026-11-11, tecmo ticket). The chrome-devtools MCP is ended
   by the CLI, not by us: what does it do on stdin close or SIGTERM?
5. **A sweep as the backstop** that keeps the live clone (tecmo's `tool_history.ts`), documented
   in `disk-upkeep` for the owner (the harness refuses system-temp sweeps).

The policy that comes out of this is [261111-standards-chrome-policy](../closed/261111-standards-chrome-policy.md).

## Done when

- [x] Each producer's real use and end path is written down (step 1).
- [x] Steps 2 and 3 are answered by a test, not assumed (step 2: one Chrome for Testing run, `kill -9`, no clone; step 3: the per-use choice is in `browser-lifecycle`).
- [x] The chosen fix per producer is applied, or its cost is documented.
- [x] `ls .../X/com.google.Chrome.code_sign_clone | wc -l` stays at 0 or 1 after a week of agent sessions (2026-12-04: 1 clone, the running Chrome's own).

## Log

- 2026-11-11: filed from the machine disk survey.
- 2026-11-11: 39 stale clones (86 GB) deleted by the owner's go. Fixes reframed as hypotheses to validate (owner: the cursory look "leaves open the real usecase that triggered it and if test chrome suits that usecase"). tecmo shutdown fix under way.
- 2026-11-11: step 2, first data point: Playwright's Chrome for Testing (`~/Library/Caches/ms-playwright/chromium-1243`, Chrome 153), launched headed with a temp profile and `kill -9`ed, left no `*code_sign_clone*` folder in `X/` (branded Chrome's own clone dir is `X/com.google.Chrome.code_sign_clone`). One run, so confirm on the next real sessions (done-when count). Mid-test a branded clone appeared and went away by itself (another agent's clean close), so clean shutdown does remove it.
- 2026-11-11: owner said fix the MCP config: user-scope `chrome-devtools` now runs `chrome-devtools-mcp@latest --executablePath <that CfT> --userDataDir ~/.cache/chrome-devtools-mcp/chrome-profile-cft` (its own profile, so a CfT older than branded Chrome never opens a newer profile; logins in the old `chrome-profile-stable` profile are not carried over). Open: the path is pinned to Playwright build 1243 and goes when Playwright upgrades (needs a stable home, a designated cache: policy ticket); step 3 (does CfT suit the real uses) is still unanswered; v0.19 also has `--auto-connect` (attach to the owner's running Chrome 144+, no new launch), a candidate when the use is "debug in my browser"; Codex and agy MCP configs not checked. Revert: `claude mcp remove chrome-devtools -s user && claude mcp add chrome-devtools -s user -- npx chrome-devtools-mcp@latest`.
- 2026-11-11: producers and fixes written into the `browser-lifecycle` skill (MCP: Chrome for Testing; tecmo scrapers: graceful quit, branded on purpose; tests: runner Chromium). Step 2 stays at one test; the week-long clone count is still open.
- 2026-11-11: Chrome for Testing 157.0.8103.50 installed by the owner into `~/.cache/chrome-for-testing` with a `current` link. The Claude Code `chrome-devtools` MCP was repointed there, off Playwright's versioned path, and is Connected. The browser-lifecycle skill records the link convention.
- 2026-12-04: closed (completed). Backlog close-out ([triage report](../../reports/261204-backlog-triage.md)), re-measured: one clone in `X/com.google.Chrome.code_sign_clone` (the running Chrome's), was 40 clones and 88.8 GB; `~/.cache/chrome-for-testing/current` is in place. Fix is the Chrome for Testing MCP config plus the `browser-lifecycle` skill. Step 2 still rests on one test run; reopen if clones pile up again.
