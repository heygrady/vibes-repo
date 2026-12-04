# Model names as roles: survey of vibes-model and vibes-package (2026-12-03)

By haiku (low), read-only. Scope: skills/, docs/, AGENTS.md, READMEs, templates, packages/*/docs,
packages/*/README.md, and *.py / *.ts source outside tests. Skipped: node_modules, .git, .yarn,
.devnotes, CHANGELOG.md, docs/field-notes.md, docs/sources/. Policy: `vibes-repo/skills/delegate/references/rigs.md`.
Format copied from `vibes-repo/.devnotes/projects/06-rig-tiers/reports/261203-model-name-survey.md`.
Line numbers are from the grep, and the approximate C counts are not exhaustive.

Buckets: **A** role by model name (becomes a tier), **B** Claude-only mechanics stated as universal,
**C** legitimately vendor-specific or historical (leave).

## vibes-model

| path:line | bucket | short quoted phrase | suggested change |
| --- | --- | --- | --- |
| AGENTS.md:28 | A | "commits to a Haiku agent at low effort" | low-tier agent at low effort |
| AGENTS.md:30 | A | "devnotes to a Sonnet agent" | mid-tier agent |
| AGENTS.md:30 | A/B | "wide reads ... to Sonnet or Explore agents" | mid-tier agent; "Explore" is Claude's (label it) |
| AGENTS.md:31 | B | "its relay is `.claude/agents/hydrogen.md`" | label as Claude's relay; agy's agent-definition path lives in adapters.md |
| AGENTS.md:104 | B | ".claude/skills link to ../.agents/skills (Claude Code)" | already labelled; keep |
| skills/label-rig/SKILL.md:129 | A | "strong reviewer in the rig (Opus low)" | high tier, low effort |
| skills/label-rig/references/calibration.md:27 | A | "strong model, Opus" | high tier |
| skills/label-rig/references/calibration.md:35 | A | "(opus low, sol low)" | high tier low; high tier low (sol is the high tier on codex) |
| skills/label-rig/references/calibration.md:58 | A, deprecated | "gemini-low on agy" | hydrogen (low): `gemini-low` is a deprecated alias |
| skills/label-rig/references/calibration.md:75-82 | A | "Opus low", "Opus control", "Sonnet medium" | high tier low; mid tier, medium effort |
| skills/label-rig/references/calibration.md:201 | A | "two blind reviewers, sonnet medium and terra low" | mid tier, medium; mid tier low |
| skills/label-rig/references/calibration.md:207 | A, deprecated | "gemini flash low" | hydrogen low (Gemini 3.x deprecated) |
| skills/label-rig/references/calibration.md:211-212 | A, deprecated | "gemini flash low", "gemini flash medium" | hydrogen low; hydrogen medium |
| skills/label-rig/references/task-card.md:16 | A | "Opus low, later Sonnet medium" | high tier low; mid tier medium |
| skills/label-rig/references/reviewer-runtimes.md:3 | A, deprecated | "(terra, luna, gemini)" | tiers; `gemini` is hydrogen |
| skills/label-rig/references/reviewer-runtimes.md:10 | C | "added gemini through the agy CLI" (bakeoff history) | leave (historical) or "agy" |
| skills/label-rig/references/reviewer-runtimes.md:74 | C | owner quote "Sonnet is a blind reviewer" | leave (owner quote; rule text above it says tier) |
| skills/model-package/SKILL.md:192 | A | "A pass a Sonnet agent runs" | a mid-tier agent |
| skills/model-package/references/service-and-environments.md:47 | A | "Codex (Terra, Sol, Luna), agy (Gemini)" | "Codex (low, mid, high tiers), agy (hydrogen, neon)" |
| skills/model-package/references/rig-core.md:8 | A | "Codex (Luna, Terra, Sol, an effort) and agy (Gemini)" | tiers; name the rig's models per rigs.md |
| skills/model-package/references/rig-core.md:33 | A, deprecated | "reviewer names (Luna, Terra, Sol, Gemini)" | tiers; drop `Gemini` as a reviewer name |
| packages/rig-core/src/rig_core/reviewers.py:29 | policy | `Reviewer("sol", ..., "medium")` | default effort is medium, but rigs.md says low by default; state the reason in a comment or set low |
| packages/rig-core/src/rig_core/reviewers.py:44 | policy | `Reviewer("opus", ..., "medium")` | same: high tier at medium needs a stated reason |
| packages/rig-core/src/rig_core/worker.py:4 | C | "Treat it like sonnet" (owner quote 2026-11-13) | keep the quote; add the rule as "a mid-tier agent" beside it |
| docs/proposals/261107-model-packages-v1.md:162 | C | "Codex (Terra, Sol, Luna), agy (Gemini), Claude SDK" | historical proposal; leave |
| docs/proposals/261107-model-packages-v2.md:197 | C | same phrase | historical proposal; leave |
| docs/principles.md:5 | C | owner quote "terra low dataset labelling rigs" | leave (quote) |
| packages/rig-core/docs/rig-core.md:17-19 | C | vendor rows "terra, sol, luna, astra", "hydrogen, neon", "haiku, sonnet, opus" | leave (legit vendor table) |
| packages/rig-core/docs/rig-core.md:49-58 | C | reviewer names and tier aliases | leave (the contract for names) |
| packages/rig-core/docs/rig-core.md:87, 101, 120-121, 536, 623 | C | "agy (Gemini)", "sonnet medium, 2026-11-07", smoke records, "hydrogen through agy" | leave (historical records or examples) |
| packages/rig-core/src/rig_core/providers/claude.py:1-14 | B/C | "The SDK drives the Claude Code CLI"; `~/.claude/projects/` | leave (vendor-specific, correctly named as Claude's) |
| packages/rig-core/src/rig_core/providers/codex.py:87, agy.py:1, factory.py, base.py:122-137 | C | model lists in docstrings; Claude transcript paths | leave |
| packages/rig-core/src/rig_core/page_picture.py:15 | C, check | `"claude": 2576,  # the high tier` | check: the comment may be wrong; it is a picture-size budget, not a tier |
| packages/rig-core/src/rig_core/quota_readers.py:32 | C | group examples "Gemini Models", "Fable" | leave (vendor data; Fable is a quota label, not a role) |
| packages/rig-core/src/rig_core/reviewer_drift.py:3, 14, 68 | C | pinned `gpt-6.1-terra`; "claude: not checked (its ids float)" | leave; see finding 3 |
| packages/rig-core/pyproject.toml:9 | C | `claude-agent-sdk>=0.2.179` | leave (dependency) |

Counts, vibes-model: A about 21 hits (4 of them deprecated Gemini names); B 3 (AGENTS.md:30, 31, 104);
C about 40 (quotes, historical records, the vendor tables and docstrings).

## vibes-package

| path:line | bucket | short quoted phrase | suggested change |
| --- | --- | --- | --- |
| AGENTS.md:44 | A | "commits to a Haiku agent at low effort" | low-tier agent at low effort |
| AGENTS.md:46 | A | "devnotes to a Sonnet agent (`board-upkeep`)" | mid-tier agent |
| AGENTS.md:47 | A/B | "passes to Sonnet or Explore agents" | mid-tier agent; Explore is Claude's, label it |
| AGENTS.md:53 | A | "Sonnet sub-agent (terra for Codex)" | mid-tier sub-agent; name the rig's model per rigs.md |
| AGENTS.md:67 | A | "(Haiku)" in the commit-everything row | (low tier) |
| AGENTS.md:68 | A | "(Sonnet)" in the board-upkeep row | (mid tier) |
| AGENTS.md:80 | A | "delegates to a Sonnet/terra sub-agent" | mid-tier sub-agent |
| AGENTS.md:135 | B | ".claude/skills -> ../.agents/skills" | label "(Claude Code)" as in vibes-model |
| AGENTS.md:150 | C | "## Not Claude?" | leave |
| skills/README.md:14 | A | "delegates to a Sonnet sub-agent" | mid-tier sub-agent |
| skills/vibes-package/SKILL.md:3 | A | "handled by a Sonnet sub-agent" | mid-tier sub-agent |
| skills/vibes-package/SKILL.md:18 | A | "a Sonnet sub-agent. If you are Codex, a terra sub-agent" | mid tier (sonnet on Claude, terra on Codex) |
| skills/vibes-package/references/loop.md:3 | A | "(Sonnet; terra if the working agent is Codex)" | mid tier; keep the rig mapping in rigs.md |
| skills/consolidate-domain/SKILL.md:21 | A | "A read-only survey is a Haiku job" | a low-tier job |
| skills/consolidate-domain/SKILL.md:22 | A | "The build and the migration are Sonnet jobs" | mid-tier jobs |

Counts, vibes-package: A 13 hits (about 2 in AGENTS.md alone are summary rows); B 1 (AGENTS.md:135)
plus Explore at AGENTS.md:47; C 1 (AGENTS.md:150). No pinned model ids in scope.

## Deprecated or pinned versions

- **Pinned, in one table (allowed):** `packages/rig-core/src/rig_core/reviewers.py:28-44` pins
  `gpt-6.1-terra`, `gpt-6.2-sol`, `gpt-6-luna`, `gpt-6.2-astra`, `gemini-4-*-low|medium`,
  `claude-haiku-5-5`, `claude-sonnet-5-5`, `claude-opus-5-5`. rigs.md allows one table per repo.
  Leave, but move them to the newest release on each drift check (see finding 3).
- **Deprecated aliases (allowed, resolve to the replacement):** `reviewers.py:60-63` `gemini`,
  `gemini-low` to hydrogen; `argon`, `argon-low` to neon. `carbon` is gone.
- **Deprecated names still in prose (fix):** `skills/label-rig/references/calibration.md:58, 207,
  211, 212` ("gemini flash", "gemini-low"); `skills/label-rig/references/reviewer-runtimes.md:3`;
  `skills/model-package/references/rig-core.md:8, 33`; `skills/model-package/references/service-and-environments.md:47`.
- **Floating Claude ids:** `reviewer_drift.py:68` says Claude is not checked. The table pins
  `claude-*-5-5`, so a newer Claude release will never raise a drift warning.

## Findings

1. **Model names still carry roles, and the deprecated Gemini names are still in the label-rig
   prose** (calibration.md, reviewer-runtimes.md, model-package references). These are the
   prose, not the table; they should become tiers, and the deprecated ones become hydrogen.
2. **`reviewers.py:29, 44` default sol and opus to medium effort**, against rigs.md "low by default at every tier". Either a stated reason beside each, or low.
3. **Claude is never drift-checked.** `reviewer_drift.py` skips Claude because its ids "float", but the table pins `claude-*-5-5`. Either check the Claude listing (`claude` CLI `/model` or the SDK's list) or read the family from a floating alias.

## Leave alone

- The REVIEWERS table, the aliases and the DEPRECATED map in `reviewers.py`, and their tests.
- Owner quotes and dated records: `docs/principles.md:5`, `worker.py:4`, `reviewer-runtimes.md:74`, `calibration.md` quotes.
- Historical proposals: `docs/proposals/261107-model-packages-v1.md`, `v2.md`.
- Vendor tables and smoke records in `packages/rig-core/docs/rig-core.md`.
- Claude-specific paths and the SDK in `providers/claude.py`, `base.py`, `quota_readers.py`, `doctor.py`.
- `packages/rig-core/pyproject.toml` (the SDK version).
- vibes-package "## Not Claude?" section and the `.claude/skills` layout note, once labelled.
- Out of scope but relevant: `vibes-model/.claude/agents/hydrogen.md` has `model: haiku` and
  `effort: low`, and `vite.config.ts` ignores `.claude/**` (toolchain). Leave, but a Claude-only path.
