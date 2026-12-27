---
name: browser-lifecycle
description: Keep browsers from leaking disk and breaking scrapers - which browser each use gets (tests on the runner's own Chromium, repo tools and agent MCP browsing on Chrome for Testing, human-looking scrapers on branded Chrome with a tuned persistent profile), the lifecycle every launch owns (graceful quit, signal handlers, bounded kill ladder, free port), owned flags for launcher libraries, the machine level (a shared Chrome for Testing cache, MCP configs for Claude Code, Codex and agy, the stale-clone sweep and who runs it), and how to prove a run leaks nothing. Use when writing or reviewing code that launches Chrome or Chromium (puppeteer, playwright, chrome-launcher, executablePath, channel chrome, remote-debugging), configuring a browser MCP, adding a scraper, upgrading a launcher library, or when /private/var/folders X is large or code_sign_clone folders pile up.
---

# Browser lifecycle

Branded Google Chrome on macOS copies its ~2.2 GB bundle to
`/private/var/folders/<..>/X/com.google.Chrome.code_sign_clone/code_sign_clone.*` at every launch
and removes the copy only on a clean quit. A SIGKILL leaks it: 86 GB had piled up by 2026-11-11
([the ticket](../../.devnotes/tickets/closed/261111-standards-chrome-code-sign-clones-leak.md)).
Chrome for Testing (Playwright's `chromium-1243`), killed with `kill -9`, made no clone (one
test). So the policy is two moves: use a browser that does not clone wherever a human-looking one
is not needed, and quit the branded one gracefully where it is.

## Which browser

| Use | Browser | Profile |
| --- | --- | --- |
| Tests (Playwright, Vitest browser mode, e2e) | The runner's own Chromium (`devices["Desktop Chrome"]` on the bundled build); never `channel: "chrome"` | Runner's temp context |
| Repo tools (fetchers, screenshotters, checkers) | Chrome for Testing or Chromium (puppeteer or playwright with `executablePath` at the shared cache) | A temp profile removed in `finally` |
| Human-looking scrapers (Cloudflare-gated sources) | Branded Chrome, on purpose | One tuned persistent profile, never a fresh one, recorded in an `asset.json` |
| Agent MCP browsing (Claude Code, Codex, agy) | Chrome for Testing, or `--auto-connect` to the owner's running Chrome (no new launch) | The MCP's own cache profile |
| The owner's own Chrome | Branded, theirs | Never touch it or kill it; it holds one live clone |

Why human-looking tasks stay: the owner's rule, "These tasks need a human-looking browser and
won't work in a test browser". A fresh profile fails too (a check on a scratch profile looped at
the human-verification page). Their fix is a graceful quit, never a browser swap. Verify them
only with the owner present, headed, on the saved profile.

## Lifecycle: every launch owns its end

The pattern is `example-legacy`'s `tools/web-fetch/chrome.ts` (`connectChrome`). Copy its shape,
not its text:

- **Quit like a user.** Ask first (CDP `Browser.close`), wait, then SIGTERM to the process group,
  SIGKILL last, each step bounded. Return which step worked so tests can assert it.
- **Close in `finally`**, and on SIGINT, SIGTERM and SIGHUP, with `onShutdown` hooks for what must
  release (a session lock). A crash path sends SIGTERM to what is left, never SIGKILL.
- **Quit what you spawned when connect fails**, found by its `--user-data-dir` (no connection to
  close exists).
- **Truncate `chrome-err.log` before launch** and pass an **explicit free DevTools port**:
  chrome-launcher 1.2.x reads the port from the last line of an append-only log, a dead port
  after any earlier launch.
- **Take the signals from the launcher** (`handleSIGINT: false`) and drop library `disconnected`
  handlers that SIGKILL; they bypass the ladder.
- **Temp profiles** go under the OS temp dir and are removed in `finally`
  ([test-temp-folders](../test-temp-folders/SKILL.md)). A persistent profile lives under
  `.local/cache/` and has an `asset.json` (`disk-upkeep`, `references/asset-record.md`).

## Owned flags for launcher libraries

A launcher's default flags are not a stable API. chrome-launcher 1.2.3 dropped `RenderDocument`
from `--disable-features` and Cloudflare stopped passing; its port-0 path reads stale ports.
So: launch with `ignoreAllFlags: true` and a flag list the repo owns (`example-legacy`
`tools/web-fetch/chrome_flags.ts`), pin the launcher's exact version, and keep a report-only test
that diffs the installed launcher's `defaultFlags()` against the owned list, so an upgrade is
reviewed on purpose. No silent launcher upgrades: a bump that touches a launcher reruns the
human-looking check with the owner.

## Machine level

- **Browser binaries are a designated shared cache**, not a per-repo download. Home:
  `~/.cache/chrome-for-testing`, installed once with
  `npx @puppeteer/browsers install chrome@stable --path ~/.cache/chrome-for-testing`, then
  `ln -sfn chrome/<build>/chrome-mac-arm64 ~/.cache/chrome-for-testing/current` (the install path
  is versioned). Every tool and MCP points `executablePath` at
  `~/.cache/chrome-for-testing/current/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`;
  an upgrade is a new install plus moving `current`, and the old build folder is then scratch.
  Installed 2026-11-11: 157.0.8103.50, about 380 MB. Playwright's own cache
  (`~/Library/Caches/ms-playwright/chromium-NNNN`) works for tests but its path changes at each
  Playwright upgrade: never pin an MCP to it for longer than a stopgap. Designate the folder
  `cache` in `disk-upkeep` terms (a rebuild is one command).
- **MCP configs** (one pattern in all three): the browser MCP launches Chrome for Testing with its
  own `--userDataDir` under `~/.cache/<mcp>/`, never the owner's profile.
  Claude Code: `claude mcp add chrome-devtools -s user -- npx chrome-devtools-mcp@latest
  --executablePath <cft> --userDataDir ~/.cache/chrome-devtools-mcp/chrome-profile-cft` (never
  edit `~/.claude.json` by hand). Codex: `[mcp_servers.chrome-devtools]` in `~/.codex/config.toml`
  with the same command and args. agy: `mcpServers` in `~/.gemini/settings.json`. For "debug in my
  browser", add `--auto-connect` instead of an executable. Browsers a vendor bundles (Codex's
  `browser@openai-bundled`, agy's browser subagent) are not ours to launch: list them, do not
  rewire them.
- **The sweep is a backstop**, not the fix: remove clones no running Chrome holds
  (`lsof -c Google | grep -o 'code_sign_clone\.[A-Za-z0-9]*' | sort -u` is the live set; `example-legacy`'s
  `packages/local-paths/tool_history.ts` keeps it). The harness refuses agent sweeps of system
  temp, so **the owner runs it** (`disk-upkeep`, `references/machine-leaks.md`).

## Verify

Count clones before and after, for a clean run and for a killed one:

```sh
X=$(getconf DARWIN_USER_DIR)  # the per-user X folder under /private/var/folders
ls -A "$X/com.google.Chrome.code_sign_clone" 2>/dev/null | wc -l   # before
# run the tool; then again with kill -9 on its Chrome
ls -A "$X/com.google.Chrome.code_sign_clone" 2>/dev/null | wc -l   # after: the same
```

A branded tool passes when the clean run and an interrupted run (Ctrl-C, SIGTERM) leave the count
unchanged; only a SIGKILL of Chrome itself may leak, and the ladder never sends it first. A
Chrome for Testing tool passes when even the killed run adds no `*code_sign_clone*`. Another
agent's or the owner's live Chrome adds one while it runs: compare against the live set.

## Do not

- Do not give a human-looking task a fresh or temp profile, or a test browser.
- Do not `kill -9` Chrome, `pkill` it, or let a library's `disconnected` handler do it.
- Do not use `channel: "chrome"` in tests or an `executablePath` at Google Chrome in a tool that
  does not need to look human.
- Do not upgrade a launcher library silently, or rely on its default flags.
- Do not pin a long-lived config to Playwright's versioned cache path.
- Do not touch or quit the owner's own Chrome, or sweep system temp from an agent.
