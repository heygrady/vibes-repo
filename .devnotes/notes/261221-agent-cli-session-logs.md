# Agent CLI session logs: what grows, how to limit it (2026-12-21)

Research only; nothing was deleted or changed. Tags: [doc] / [source] (URL), [local] (checked on this Mac),
[inferred]. Versions [local]: Claude Code 2.1.354; Codex 0.179.0 in the npx cache (the shell's `codex` is an
alias to `npx --yes @openai/codex@latest`), while rig-core drives its bundled 0.167.0; agy 1.6.1; Grok 1.0.106.

Owner direction: graceful, not brutal. Order of preference: **1 configure, 2 ask the tool, 3 prune gently
(only what neither covers), 4 leave alone.**

## Summary

| Tool / place | Size now [local] | Older than 7 days [local] | Built-in retention | No-log flag | Group |
|---|---|---|---|---|---|
| Claude `~/.claude/projects` | 2.0 GB (subagents 1.1, main 0.9) | ~0.7 GB | `cleanupPeriodDays` (now 14, default 30) | `--no-session-persistence` | 1 |
| Claude `/private/tmp/claude-501` | 17 GB at start, 6.5 GB at end (13 earlier today) | 3.1 GB, 65k files | goes with the transcript | same flag (see gaps) | 1, then 3 |
| Codex `state_5.sqlite` | 6.3 GB | ~6.1 GB of prompt text | none | `--ephemeral` | 2 |
| Codex `thread_history_1.sqlite` | 4.1 GB | ~3.5 GB of item text | none | `--ephemeral` | 2 |
| Codex `sessions/` | 187 MB | 120 files, 37 MB | none (compresses at 7 days) | `--ephemeral` | 2 |
| Codex `logs_2.sqlite` + WAL | 115 MB | n/a | self-pruning | - | 4 |
| agy `conversations/` + `brain/` | 1.4 GB + 0.77 GB (503 conversations) | ~0.72 + 0.34 GB | none since 1.5.15 | **none** | 2 |
| Grok `sessions/` | 205 MB | 116 MB | `storage.cleanup_ttl_days` (off) | **none** | 1 |

Disk at measurement: 19 GiB free of 460.

Main corrections to what the skills say now:
- agy no longer caps at 500 conversations and it **does** have delete commands.
- Claude's sweep does delete a session's scratchpad, together with its transcript.
- Removing Codex rollout files (rig-core `forget`, tecmo `tool_history.ts`) leaves the database rows, which is
  where almost all of Codex's 11 GB is.

## Claude Code

### Places
[doc] https://code.claude.com/docs/en/claude-directory
- Swept by retention: `projects/<p>/<session>.jsonl`, `<session>/subagents/`, `tool-results/`, `file-history/`
  (12 MB), `plans/`, `debug/`, `paste-cache/`, `session-env/`, `tasks/`, `shell-snapshots/`, `backups/`,
  `uploads/` and the session scratchpad.
- Kept until deleted: `history.jsonl` (8 MB; trimmed by age only under the HIPAA configuration),
  `stats-cache.json`, small caches.
- **Never delete:** `projects/<p>/memory/` (255 files in 8 projects here [local]), `.credentials*`,
  `~/.claude.json`, `settings.json`, `plugins/`, `skills/`, `agent-memory/`, `jobs/` and `daemon/`
  (background-session state, 65 MB).
- Memory: the sweep **does not delete** memory files; it removes the directory only if empty for the whole
  period; before 2.1.228 it could delete old files in folders inside it. [doc, same page]
- **Danger: `claude purge <path>` / `--all` deletes transcripts AND auto memory.** It is not an age prune. Never
  script it. [doc]
- `~/.local/share/claude/versions/bundles` is 1.9 GB (installer-managed; leave).

### Retention
- `cleanupPeriodDays`, any settings file (use `~/.claude/settings.json`), whole days, default 30, minimum 1
  (0 is rejected). [doc] https://code.claude.com/docs/en/settings-reference
- Runs as a background sweep after a session starts; not in `--bare` sessions; pauses if settings cannot be
  read or parsed. [doc]
- `desktopSessionCleanupPeriodDays` (user or managed, default 0 = keep at any age): Desktop/Cowork
  transcripts are exempt from `cleanupPeriodDays` without it. Set both to 7. [doc] Only 1 desktop transcript here
  [local].
- Known bugs: [#115003](https://github.com/anthropics/claude-code/issues/115003), open: sessions with a
  companion folder not deleted (reported on Windows, 2.1.339). Not seen here: no top-level transcript is older
  than 14 days, and all 335 older subagent files belong to sessions still in use [local].
  [#58154](https://github.com/anthropics/claude-code/issues/58154) (closed as duplicate): orphaned subagent
  folders; 0 orphans here [local]. Changelog [local `~/.claude/cache/changelog.md`]: 2.1.101 fixed
  `--setting-sources` without `user` ignoring the setting; 2.1.323 fixed temp files left at expiry.
- 7 days frees about 0.7 GB of transcripts now. It will not touch most of the temp folder, which is recent.

### One call with no log
- `claude -p ... --no-session-persistence` (print mode only), SDK TypeScript `persistSession: false`, or
  `CLAUDE_CODE_SKIP_PROMPT_HISTORY=1` (all modes; also skips prompt history). [doc claude-directory, env-vars
  https://code.claude.com/docs/en/env-vars] Introducing version: **not established**.
- Fixes that matter: 2.1.323 (long tool results left behind), 2.1.354 (background command output left in temp).
  [local changelog] Keep at 2.1.354 or later.
- Breaks: `--resume`, `--continue`, rewind.
- Still written: the temp folder for the working directory [local: rig-core `base.claude_scratch` removes it for
  this reason]. Whether anything lands in `history.jsonl` or `~/.claude.json`: to prove.

### Temp folder
`/private/tmp/claude-501/s/<id>/scratchpad` (17 GB at start, 6.5 GB at end: one session's folder went from 10 GB to
6 MB while this research ran; three others hold 2.3, 2.0, 1.2 GB) and `claude-501/<project>/<session>/` (task output, older scratchpads; a few MB).
`CLAUDE_CODE_TMPDIR` moves it [doc]. It holds 1,900+ **symlinks**, into `~/.claude/projects`, `node_modules` and
skills [local]: any script must never follow them. 55 `...rig-reviewer-*` folders from 2026-12-19 remain
(19 MB), with no transcript project, so the sweep will never reach them [local + inferred].

## Codex

### Places [local]
- `state_5.sqlite` 6.3 GB: 41,966 threads; `title`, `first_user_message` and `preview` each average 49 KB (the
  whole prompt, three times). 30,004 are `exec` threads (mostly Sep-Nov); 4,375 December rows are rig-core
  reviewer threads. 41,699 rows have no rollout file left.
- `thread_history_1.sqlite` 4.1 GB: 3.6 GB of `thread_items` JSON.
- `sessions/YYYY/MM/DD/rollout-*.jsonl[.zst]` 187 MB; `history.jsonl` 9 MB; `logs_2.sqlite` 75 + 39 MB WAL;
  `packages/` 0.9 GB, `cache/` 0.2 GB, `.tmp/` 0.13 GB, `generated_images/` 45 MB.
- **Never delete:** `auth.json`, `config*.toml`, `*.config.toml`, `hooks.json`, `rules/`, `skills/`, `plugins/`,
  `memories*`, any `*.sqlite`/`-wal`/`-shm` file, `generated_images/` (user output).

### Retention
- **No age setting.** [doc] https://learn.chatgpt.com/docs/config-file/config-reference (first 100k characters
  read); feature request [#6015](https://github.com/openai/codex/issues/6015).
- Rollouts 7+ days old are compressed, never deleted. [source]
  https://raw.githubusercontent.com/openai/codex/main/codex-rs/rollout/src/compression.rs
- `thread_history_1.sqlite` has no retention and no reconciliation with rollouts; freed pages are not returned.
  [#45231](https://github.com/openai/codex/issues/45231), open.
- `logs_2.sqlite` prunes itself (about 10 days; per-thread 10 MiB / 1,000 rows) but the file never shrinks:
  [#35823](https://github.com/openai/codex/issues/35823), [source]
  https://raw.githubusercontent.com/openai/codex/main/codex-rs/state/src/runtime/logs.rs
- Settings that do exist: `history.max_bytes` and `history.persistence = "none"` (prompt history only). [doc]

### One call with no log
- `codex exec --ephemeral` ("Run without persisting session files to disk") [local help]; SDK
  `thread_start(ephemeral=True)`. [doc] https://developers.openai.com/codex/noninteractive
  Introducing version not established; in use here on 0.167.0 since 2026-11-07.
- Breaks resume and fork. `--trust` still persists. [local help] `logs_2.sqlite` still logs [inferred].
- Does it also skip the two databases? A single user test on 0.172.0 says yes
  ([Qiita](https://qiita.com/supportapp3/items/48ddf2dba69dc2382f41)); no official statement. To prove.
- Local evidence: 567 of 629 rig reviewer threads of the last 3 days have two turns, so these are diagnostic
  runs (`keep=True`), not ephemeral leaks [local + inferred].

### Deleting old threads: ask the tool
- `codex delete --force <uuid>` [local help]. Removes the rollout, the `state_5` rows and the `thread_history`
  rows, **and cascades to spawned descendants without listing them**; refuses threads with forks; a failed
  delete is atomic in the #45231 tests (other reports say a partial delete can happen). [#45231]
- `codex archive` only moves; it frees nothing [inferred].
- Ids come from a read-only query (skip pinned or renamed, 255 here):
  `select id from threads where updated_at < strftime('%s','now','-7 days') and is_pinned=0 and name is null`
  opened as `file:...state_5.sqlite?mode=ro`. No thread older than 7 days has a child newer than that [local].
- **The files will not shrink**: freed pages stay inside and get reused. Shrinking needs `VACUUM` with every
  Codex process stopped (CLI, app-server daemon, ChatGPT app), about as much free disk as the file, and reverses
  the owner's 2026-11-07 "those databases can stay". Owner decision; not part of the default.
- 41k deletes may take hours; time 10 first. Use the newest Codex, not the 0.167.0 bundle, against a database a
  newer version wrote [inferred].

## agy (Antigravity CLI)

### Places (`~/.gemini/antigravity-cli`) [local]
`conversations/<id>.db` 1.4 GB (503), `brain/<id>/` 0.77 GB, `conversation_summaries.db` 160 MB (762 rows, so
~259 point at nothing), `annotations/` 9,240 files / 37 MB, `presence/` 11,041 empty files (nearly all orphans),
`log/` 117 files 14 MB (oldest 9 days), `scratch/` 7 MB, `history.jsonl` 2 MB.
Other `~/.gemini` folders (`antigravity`, `antigravity-ide`, `antigravity-backup`, ~30 MB each): leave.
**Never delete:** `oauth_creds.json`, `jetski-standalone-oauth-token`, `google_accounts.json`, `config/`,
`settings.json`, `skills/`, `knowledge/`, `jetbox_summaries_proto.pb`, any `.db` by hand.

### Retention
- None. 1.5.15 "keep all saved conversations ... by default; previously the CLI pruned ... beyond the 500 most
  recent". [local `agy changelog`; https://github.com/google-antigravity/antigravity-cli/blob/main/CHANGELOG.md]
  No retention key found in help, changelog or the current settings keys.

### Commands (since 1.5.19; `compact` 1.5.20) [local]
- `agy conversations clean --older-than 7d --dry-run`, then `... -y`. Also `--keep-recent N`, `--min-size`,
  explicit ids. Removes subagents with their parent. Dry run today: 13 main + 310 subagents, 686 MB.
- Known bugs, both open: [#1984](https://github.com/google-antigravity/antigravity-cli/issues/1984) (1.5.19/20:
  leaves `brain/<id>/` and cache/jetbox entries; summary rows return) and
  [#2401](https://github.com/google-antigravity/antigravity-cli/issues/2401) (1.5.24/26: same). No fix announced;
  behaviour on 1.6.1 to prove.
- Do not use `compact` for pruning: it keeps the originals as backups.

### One call with no log: **not possible**
- No flag, env var or setting. Requested in
  [#2472](https://github.com/google-antigravity/antigravity-cli/issues/2472) (`--no-save`), open.
- Graceful substitute: keep the `conversation_id` the call returns and, when no later turn is needed, run
  `agy conversations clean -y <id>`. It is written first, then removed; leftovers per #1984.
- `HOME=<throwaway>` is a **hack**: each home needs its own sign-in on macOS and every tool agy starts sees the
  wrong home (#2472). Not recommended.
- `--log-file` can redirect the per-call CLI log [local help]; effect to prove.

## Grok

- `~/.grok/sessions/<cwd>/<id>/`. Every session, headless too, is saved. [local docs `17-sessions.md`]
- **`[storage] cleanup_ttl_days = 7`** in `~/.grok/config.toml`: idle sessions are deleted after N days; unset or 0
  off. "Shell route only; the daemon route doesn't clean up its sessions." [local docs `26-config-reference.md`]
  Which route our `-p` workers take: not established.
- Also `grok sessions delete <id>`, `grok du`, `grok worktree gc --max-age 7d --dry-run` (no worktrees here).
- No no-persistence flag. A read-only `~/.grok` makes persistence "fail silently" (documented for CI); a hack for
  a workstation. Our grok worker continues sessions, so it needs persistence anyway.
- `logs/unified.jsonl` 4 MB, `downloads/` 188 MB (current binary): leave. Never delete `auth.json`, `config.toml`,
  `memory/`.

## Callers

`vm` = `vibes-model/packages/rig-core/src/rig_core`. No direct CLI spawn was found in football-scans or tecmo;
their miners go through rig-core (the search was by argv/SDK patterns, not exhaustive).

| File:line | Tool | What it passes | Use | Avoids logs today |
|---|---|---|---|---|
| `vm/providers/claude.py:140` | claude (SDK) | `--no-session-persistence` unless `keep` or resuming; no tools, no settings | bulk mining | yes; diagnostic runs keep, then remove the project |
| `vm/providers/codex.py:113` | codex (SDK app-server) | `ephemeral=not self.keep`, read-only | bulk mining | yes; **diagnostic runs no** |
| `vm/providers/codex.py:73` (from `base.py:254`) | codex | unlinks the rollout only | cleanup | **leaves database rows** |
| `vm/providers/agy.py:82-104` | agy | `--sandbox --output-format stream-json --settings ... [--conversation] --print` | bulk mining | **no** |
| `vm/worker/launch.py:113` | agy | `--output-format stream-json --settings [--conversation] --print` | continued worker | no (needed) |
| `vm/worker/launch.py:177` | codex | `exec [resume] --model -c ... --json -o` | continued worker | no (needed) |
| `vm/worker/launch.py:251` | claude | `-p --session-id/--resume --settings` | continued worker | no (needed) |
| `vm/worker/grok.py:228-235` | grok | `-p --session-id/--resume --no-memory ...` | continued worker | no (needed) |
| `vm/quota_readers.py:56` | agy | `-p /usage --output-format json` | one-shot probe | unknown (to prove) |
| `vm/quota_readers.py:156` | claude | `-p /usage --output-format json --setting-sources ""` | one-shot probe | **no**: 100 probe transcripts, 99 under the home-folder project [local] |
| `vm/quota_readers.py` `_codex_sdk` | codex app-server | rate-limit read, no thread | probe | yes |
| `vm/providers/agy.py:253`, `codex.py:206` | agy, codex | `models`, `debug models` | listing | no thread |
| `~/.local/bin/ccommit:15`, `agy-commit-all:15` | agy | `--dangerously-skip-permissions --print` | one-shot | no |

Also: `tecmo-super-bowl/packages/local-paths/tool_history.ts` already prunes agy (2 days) and Codex rollouts
(3 days; archives interactive ones). It deletes agy `.db` and `brain` by hand and Codex rollouts only, which
orphans database rows (tecmo `docs/storage.md` says so for Codex; agy's 762 vs 503 rows is likely the same
[inferred]). Replace it with the tools' commands.

## Recommended actions, in order

### 1. Configure (no script of ours afterwards)
1. `~/.claude/settings.json`: `"cleanupPeriodDays": 7`, `"desktopSessionCleanupPeriodDays": 7`.
2. `~/.grok/config.toml`: `[storage]` / `cleanup_ttl_days = 7`; then confirm old sessions actually go.
3. `~/.codex/config.toml`: `[history]` / `max_bytes = <cap>` (minor).
4. rig-core: add `--no-session-persistence` to the claude `/usage` probe; keep mining calls ephemeral; make
   diagnostics opt-in where they default on (e.g. `block-type-model` `miner/c4.py:394` has `diagnostic=True`).

### 2. Ask the tool
1. rig-core `codex.forget`: `codex delete --force <thread>` instead of unlinking the rollout.
2. rig-core agy `release`: `agy conversations clean -y <conversation_id>` (after proving 1.6.1 leftovers).
3. Regular: `agy conversations clean --older-than 7d -y` (dry run logged first). This removes old interactive
   conversations too, which matches "no history older than 7 days".
4. Regular: Codex, the id query above plus `codex delete --force`, dry run first. First run is a one-off backlog
   of ~41k threads; tell the owner that ChatGPT/CLI history older than 7 days goes.
5. Then retire the hand deletes in `tool_history.ts`.

### 3. Prune gently: only the Claude temp folder
Evidence that nothing else does it: the sweep removes a scratchpad only along with its transcript [doc];
`--no-session-persistence` calls have none; `claude purge` does not touch temp [doc]; 55 leftover reviewer
folders here [local]; 17 GB at its peak today, 3 GB older than 7 days.

A careful script:
- dry run by default;
- only `claude-<uid>/s/<id>/scratchpad` and `claude-<uid>/<project>/<session>/`; anything unrecognised stays;
- idle only: no open file (`lsof`), no write anywhere inside for 7 days (newest mtime, not the folder's), not a
  listed session;
- never follow symlinks (`lstat`); `git worktree remove` for worktrees; skip repos with uncommitted work;
- report large idle folders instead of deleting what cannot be rebuilt (existing `agent-temp.md` rule);
- an orphan (no matching transcript) is a candidate, not proof: `s/<id>` names could not be mapped to sessions.

The bulk of it is days old, so the real fix is producers removing checkouts and job output when done,
plus a size warning.

### 4. Leave alone
Claude `history.jsonl`, plugins, jobs, version bundles, `bash-edit-diff` (17 MB); Codex `logs_2.sqlite`,
`packages/`, `.tmp` (3,833 tiny `git-*` folders); agy `presence/`, `annotations/`, `log/`, other `~/.gemini`
folders; Grok downloads and logs. Small, self-limiting or owned by the tool. Database file sizes: owner decision.

### Where monitoring plugs in
`repo-doctor storage` (`vibes-repo/packages/repo-doctor/src/storage/check.ts`, `checkStorage(repo, ...)`;
`docs/storage.md`) is per-repo and read-only. The natural place is a sibling machine-level module in
`src/storage/` behind its own flag, reporting warnings the way `storage-backup-scope` does (exit 0), with any
apply step shaped like `--expire` / `--apply` in `expire.ts`. It should run once per machine, not per repo.
Cheap signals: `du` of the five places, `agy conversations list`, a read-only Codex thread count, free space.

### Skills to correct
`disk-upkeep/references/agent-cli-state.md`: the agy bullet (cap, "no delete command", "F4 only"), Codex
(delete command; rollouts are the small part), Claude (7 days, desktop key). `agent-temp.md`: the sweep covers
scratchpads of expired transcripts. rig-core `providers/agy.py` docstring is out of date.

## Proved on this Mac, 2026-12-21 (corrects the sections above where they differ)
Counts of threads, items, conversations, projects and temp folders before and after small calls.

- **Claude** 2.1.354, `-p --no-session-persistence`: no transcript, `history.jsonl` line or `~/.claude.json`
  project. It leaves an empty temp folder and an empty `~/.claude/session-env/<id>`.
- **Codex** ephemeral (`exec` 0.179.0 and rig-core's SDK 0.167.0): no row in either database, no rollout.
- **agy** 1.6.1: `/usage` saves no conversation. Every other call does; its id is in the first stream-json
  event. `clean -y <id>` (0.09 s) removes the `.db` and its row but leaves `brain/<id>`, and later runs never
  tidy it. An unknown id exits 1.
- **`codex delete --force <id>`**: rows gone from both databases and the rollout too, 0.4 to 0.5 s, with Codex open.
- **Codex history**: 40,988 threads over 7 days old, 239 of them named, none pinned. An `mode=ro` read fails when
  the database has no `-wal`; `immutable=1` works then.
- **macOS** clears `/tmp` itself: `/usr/libexec/tmp_cleaner`, at midnight, files untouched for 3 days.
- **rig-core live** (luna, helium and haiku, each an answer, a diagnostic turn and a release): every count the same
  before and after. agy's `log/` grows by one small file per call.
- **First prune**: agy 2.1 to 1.0 GiB (323 conversations) and 373 MiB of `brain/` copies; Codex 510 threads.
  4 min 4 s in all, nearly all of it Codex.
- **Not proved**: Claude's sweep at 7 days and Grok's TTL. Both were set today and neither has swept yet.
