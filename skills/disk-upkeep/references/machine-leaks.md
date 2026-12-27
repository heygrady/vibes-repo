# Machine leaks in `/private/var/folders`

The first place to look when the `du` sum is far under `df` (2026-11-11: 342 GiB measured of
422 GiB used; 108 GB was here). The per-user folder is `/private/var/folders/<xx>/<hash>/`, with
`T` (`$TMPDIR`), `X` (code-sign clones and similar) and `C` (caches). Latest survey:
vibes-repo `.devnotes/notes/261111-machine-disk-survey.md`.

## Measure huge folders

`ls *` and `du *` globs fail on hundreds of thousands of entries, and one `du` over the tree can
run past seven minutes. Use `find` and group by prefix:

```
find "$TMPDIR" -maxdepth 1 -mindepth 1 | wc -l
ls -A "$TMPDIR" | sed -E 's/[-_.][A-Za-z0-9]{6,}.*$//; s/[0-9]+$//' | sort | uniq -c | sort -rn | head
du -skx <the X, C children one by one> | sort -n | tail
```

A prefix names the producer (`vibes-flow-` is the flow tests). The newest mtime says if it is
still being made.

## Chrome code-sign clones

Branded Google Chrome copies its app bundle (about 2.2 GB) into
`X/com.google.Chrome.code_sign_clone/code_sign_clone.<id>` at each launch and removes it on a
clean exit. A killed Chrome leaks it; an agent-launched Chrome (the chrome-devtools MCP,
Playwright or puppeteer on `channel: 'chrome'`, an `executablePath` at Google Chrome) is killed
by the session ending. Only the clone a running Chrome holds open is live:

```
lsof -c Google 2>/dev/null | grep -o 'code_sign_clone\.[A-Za-z0-9]*' | sort -u
```

Every other clone is scratch. Producer fix: Chrome for Testing, Chromium or the headless shell
for agent browsing; close the browser instead of killing it; a sweep that keeps the live clone
(`example-legacy`'s `packages/local-paths/chrome_clones.ts` is one). The freed space shows in `df` within a day
(SKILL.md, step 4). The policy (browser per use, lifecycle, owned flags, the sweep's owner) is
the [browser-lifecycle](../../browser-lifecycle/SKILL.md) skill.

## $TMPDIR test leaks

Test helpers that `mkdtemp` and never remove the folder add a few hundred entries per test run.
The sweep keeps young folders and only a named set of prefixes, and is the owner's when the
harness refuses it:

```
cd "$TMPDIR" && find . -maxdepth 1 -mindepth 1 -user "$USER" -mtime +2 \( -name 'vibes*' -o -name 'repo*' ... \) -exec rm -rf {} +
```

The producer fix is in the tests: register every folder and remove it in `afterAll`.
