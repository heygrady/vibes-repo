# Machine disk survey, 2026-11-11 (read-only)

Surveyed from football-scans (Haiku pass, then corrected by hand). Nothing was deleted, moved,
vacuumed or thinned; the owner runs the deletes below. Rows: [261111-machine-disk-survey.tsv](261111-machine-disk-survey.tsv).
Burndown ticket: [261111-standards-machine-disk-burndown](../tickets/closed/261111-standards-machine-disk-burndown.md).
Units are GiB unless marked GB.

## Accounting (corrected)

The Mac internal drive is 494 GB with about 14 GB free (floor 15 GiB). The Data volume uses about
422 GiB; `du` over every known spot summed to about 342 GiB. The first pass called the 80 GiB gap
"unexplained" and suspected snapshots. It is mostly explained by one folder that was never sized,
`/private/var/folders/dc/f4h6mzzn5js97k3gb_4fq_mw0000gn`:

- **`X/com.google.Chrome.code_sign_clone/` = 88.8 GB.** 40 `code_sign_clone.*` folders of about
  2.2 GB, created Nov 2-9. Google Chrome copies its app bundle at each launch and leaks the copy when
  it is killed. Agent-launched Chrome is the likely producer (the chrome-devtools MCP, or Playwright
  or puppeteer on branded Chrome). Only `code_sign_clone.bmMeLl` is held open by the running Chrome.
- **`T/` ($TMPDIR) = 19.4 GB in 318,898 entries.** Tool tests that `mkdtemp` and never clean up.
  Prefixes by count: random names 71k, pkg 56k, vibes-flow 50k, vibes 27k, repo 22k, code-rules 19k,
  codex 17k, vibes-flow-gh 12k, tmp 10k, vibes-hooks 6k, new-repo-test 4k, vibes-flow-host 3k,
  vibes-flow-pr 3k, storage 2k, secrets-bin 1.6k; plus repo-doctor-*, rig-reviewer-*,
  pytest-of-heygrady (233 MB), node-compile-cache.
- The harness's auto mode refused the sweep of these system temp folders (shared scratch), so the
  owner runs it.

That is about 108 GB; the rest of the gap is APFS overhead, purgeable space and the snapshots below.

**Time Machine.** Hourly local snapshots (10-15 of them), destination `/Volumes/Backup`. Local
snapshots are whole-volume APFS snapshots: `tmutil addexclusion` affects only what is copied to the
backup, not the local snapshots. Deleted files stay pinned until the snapshots age out (about 24 h)
or are thinned. The leaked Chrome clones predate every current snapshot, so freeing them needs the
owner's thin afterwards. Churn-heavy files pin old blocks for a day (football-scans
`.local/store/blocks.sqlite`, 34 GB, rewritten by jobs; its WAL once reached 22.6 GiB).

## Owner commands (run in this order)

```
# 1. Stale Chrome code-sign clones (~86 GB). Keeps any clone a running Chrome holds open.
D=/private/var/folders/dc/f4h6mzzn5js97k3gb_4fq_mw0000gn/X/com.google.Chrome.code_sign_clone
LIVE=$(lsof -c Google 2>/dev/null | grep -o 'code_sign_clone\.[A-Za-z0-9]*' | sort -u)
for c in "$D"/code_sign_clone.*; do echo "$LIVE" | grep -qx "$(basename "$c")" || rm -rf "$c"; done
# 2. Leaked test temp folders older than 2 days (~19 GB)
cd "$TMPDIR" && find . -maxdepth 1 -mindepth 1 -user "$USER" -mtime +2 \( -name 'pkg*' -o -name 'vibes*' -o -name 'repo*' -o -name 'code-rules*' -o -name 'new-repo-test*' -o -name 'storage*' -o -name 'secrets-bin*' -o -name 'tmp*' -o -name 'rig-reviewer*' \) -exec rm -rf {} +
# 3. Then release the snapshot pins (owner's call)
tmutil thinlocalsnapshots / 200000000000 4
```

## Top items (unique GiB)

| # | Item | GiB | Designation | Owner / note |
| --- | --- | ---: | --- | --- |
| 1 | `/private/var/folders/.../X` Chrome code-sign clones | 88.8 | scratch (stale) | machine; owner command 1; producer ticket |
| 2 | football-scans `.local/store/blocks.sqlite` | 31.9 (34 GB) | keep, this | football-scans; 4.3 GB freelist; no in-place VACUUM (below) |
| 3 | tecmo `.local/cache` | 25.5 | mostly designated | tecmo; claim-relevance-embeddings 7.05 is hot |
| 4 | `/private/var/folders/.../T` ($TMPDIR) | 19.4 | scratch | machine; owner command 2; producer ticket |
| 5 | `~/.cache/huggingface` | 15.1 | keep (designated) | both repos; hub/blobs 3.2 |
| 6 | Steam | 13.3 | owner decision | games |
| 7 | `~/.claude/projects` | 11.7 | owner decision | Claude Code transcripts; `cleanupPeriodDays` governs retention |
| 8 | Claude Desktop `vm_bundles` | 10.2 | owner decision | `~/Library/Application Support/Claude/vm_bundles`, from 2026-10-26 |
| 9 | `~/.yarn/berry` | 9.5 | cache | yarn's own cache clean |
| 10 | `~/.codex` 8.2, `~/.gemini` 6.0 | 14.2 | scratch | open leak ticket in tecmo 261025 |
| 11 | tecmo `.local/research/project-50` | 6.1 | keep while it runs | tecmo; archive finished subfolders |
| 12 | Oxygen Not Included 5.2, CrossOver 4.7, Whisky 3.25, OpenEmu 3.0 | 16.2 | owner decision | with Steam, about 30 GiB of games and emulators that could move to the Archive drive |
| 13 | `~/.cache/uv` | 5.3 | cache (shared) | `uv cache prune --force` |
| 14 | `/private/tmp/claude-501` | 5.2 | session scratch | mostly football-scans sessions |
| 15 | /Applications iMovie 3.5, GarageBand 1.1; sleepimage 2.0 | 6.6 | owner decision | |

## Owner decisions (not touched)

Games and emulators (Steam 13.3, Oxygen 5.2, CrossOver 4.7, Whisky 3.25, OpenEmu 3.0: about 30 GiB,
could move to the Archive drive); Claude Desktop `vm_bundles` 10.2; `~/.claude/projects` 11.7
(`cleanupPeriodDays`); `~/.yarn/berry` 9.5 (`yarn cache clean`); `~/.codex` 8.2 and `~/.gemini` 6.0
(tecmo 261025); `~/.cache/uv` 5.3 (`uv cache prune --force`); iMovie and GarageBand; sleepimage 2.0
(hibernatemode 3). Time Machine snapshots are working as intended and are not a decision item.
`~/.cache/huggingface` is designated keep. tecmo `.local/cache` is mostly designated.

## blocks.sqlite

34 GB, rewritten by jobs, about 4.3 GB of freelist pages (1,060,412 x 4096). An in-place `VACUUM`
needs about 34 GB of headroom and rewrites the whole file into the snapshots: do not run one. A
churn-heavy store needs headroom equal to its rewrite size, or a non-backed-up APFS volume (owner
decision).

## Producers (ticketed, not fixed)

- Test temp leaks: [261111-standards-test-tmpdir-leaks](../tickets/closed/261111-standards-test-tmpdir-leaks.md).
- Chrome clones: [261111-standards-chrome-code-sign-clones-leak](../tickets/closed/261111-standards-chrome-code-sign-clones-leak.md).

## Commands (re-runnable, read-only)

```
df -h /System/Volumes/Data
diskutil apfs list | grep -iE "Capacity|Snapshot|Volume|Name:"
du -skx /Users/heygrady/* /Users/heygrady/.[!.]* | sort -n | tail -40
cd /Users/heygrady/Library && du -skx ./* ./.[!.]* | sort -n | tail -25
cd "/Users/heygrady/Library/Application Support" && du -skx ./* ./.[!.]* | sort -n | tail -30
du -skx /Users/heygrady/.cache/* /Users/heygrady/.claude /Users/heygrady/.codex /Users/heygrady/.gemini /Users/heygrady/.yarn
du -skx /Users/heygrady/projects/_fun/football-scans/.local/* (one call, hard links deduped)
du -skx /Applications/* /Library/* /private/tmp/* /private/var/db/* | sort -n | tail -20
# the gap: /private/var/folders, per child, never a glob over T
V=$(getconf DARWIN_USER_DIR); ls "$V/.."            # the <..>/ folder holding T, X, C
du -skx "$V"../X/* "$V"../C/* 2>/dev/null | sort -n | tail
find "$(getconf DARWIN_USER_TEMP_DIR)" -maxdepth 1 -mindepth 1 | wc -l
ls -A "$(getconf DARWIN_USER_TEMP_DIR)" | sed -E 's/[-_.][A-Za-z0-9]{6,}.*$//; s/[0-9]+$//' | sort | uniq -c | sort -rn | head
lsof -c Google | grep -o 'code_sign_clone\.[A-Za-z0-9]*' | sort -u    # the live clone
tmutil listlocalsnapshots /   ;   tmutil destinationinfo
pmset -g | grep -i hibernate ; sysctl vm.swapusage
sqlite3 <db> 'PRAGMA freelist_count; PRAGMA page_size;'               # freelist share of a store
```
