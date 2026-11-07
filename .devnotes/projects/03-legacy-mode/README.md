# 03 - Legacy mode: onboarding a repo with a lot of debt (tecmo as the canary)

Planning for the owner (2026-11-06). Owner: "For these kinds of legacy repos where there are many
many policy violations you take the approach of policing new work and defining clearly where the
refactor boundaries are ... We should still be able to do a normal workflow but there will be
tickets (some quite broad and parked) for the packages and apps that need brought in line or
archived or deleted. ... tecmo is pretty well aligned except for some file size issues in the
legacy code."

Tickets: [261106-standards-legacy-mode](../../tickets/closed/261106-standards-legacy-mode.md) (the
tools), [261106-adoption-tecmo](../../tickets/open/261106-adoption-tecmo.md) (the onboarding).
Read-only survey of `~/projects/_fun/tecmo-super-bowl` at `7ba60229` (2026-11-07): code-rules and
pkg-doctor run from vibes-repo against it, `git ls-files` line counts; nothing written there.

## 1. tecmo by the numbers

**Shape.** 103 folders under `apps/` (5), `packages/` (43) and `tools/` (55), plus 23 loose
`tools/*.ts`. 3,158 tracked source files (`.ts .tsx .py .astro .js`), about 1.05M lines. Root
`deno.json`: workspace `apps/* packages/* tools/*`, `nodeModulesDir: "auto"` (Deno owns
`node_modules`), **1,024 tasks**. uv workspace of 8 members (one excluded on purpose:
`tools/embedding-gemma2-runtime` has its own lock). Root `package.json` is a 2-line stub; Node
24.11.1 is pinned.

**File size** (all tracked sources; code-rules itself sees less, below): **562 files over 500
lines, 480 between 300 and 500**; 104 over 1,000, 15 Python files over 2,000.

| Folder                          | Kind    | Files | Lines | 300-500 | >500 |
| ------------------------------- | ------- | ----: | ----: | ------: | ---: |
| tools/scouting-report-mining    | py      | 1,328 |  455k |     224 |  255 |
| tools/project-47                | scripts |   486 |  168k |      78 |   95 |
| apps/scouting-identity-astro    | deno    |   339 |   84k |      36 |   42 |
| packages/player-ratings-ml      | py      |   140 |   47k |      26 |   31 |
| packages/unified-player-data    | deno    |    59 |   23k |       8 |   13 |
| tools/corpus-build-snapshot     | scripts |    52 |   31k |      11 |   13 |
| tools/legacy-marker-heal        | scripts |    46 |   23k |       4 |    9 |
| packages/article-corpus         | deno+py |    52 |   16k |       5 |    8 |
| packages/player-identity        | deno    |    62 |   14k |       5 |    8 |
| tools/project-53, project-50    | scripts |    71 |   24k |      11 |   13 |
| 47 more folders                 | mixed   |       |       |      72 |   75 |

Worst files: `tools/local-storage/lifecycle.ts` 14,259 (its test 7,957),
`tools/project-47/column_seam_v2_study.ts` 5,782, `tools/legacy-marker-heal/magazine_page.ts`
5,218, `person_evidence/identification_verdicts.py` 4,894, scouting-report-mining `cli.py` 4,162
and `block_flow_learning.py` 4,154, `apps/scouting-identity-astro/.../block-flow/service.ts` 3,999.
Tests are part of it: 52 Python test files over 500.

**code-rules today: 505 errors, 277 warnings**, but only over the 10 folders with a
`package.json` or `pyproject.toml`. It does not see the 66 Deno-only workspaces (`deno.json`) or the
28 folders with no manifest (the `tools/project-NN` script folders among them), so it finds 298 of
the 562 oversized files. Deno manifests are the first thing loose mode needs.

**Imports.** Python (seen): 206 `import-boundary` errors, 179 deep imports
(`tecmo_article_corpus.reader` and friends: 84 into article-corpus, 49 into scouting-report-mining,
44 into player-ratings-ml) and 27 undeclared dependencies (23 of them `packages/article-corpus`
importing the tool `tecmo-scouting-report-mining`, a package depending on a tool). One
`dependency-direction` error: the app `scouting-ml-api` depends on that tool. TypeScript (unseen,
counted by grep): about 384 relative imports into other workspaces (`../../packages/...`) from
about 190 files, 117 of them in `tools/project-47`. The 62 subpath specifiers
(`@tecmo/player-identity/join`) are declared in `deno.json` `exports`; they are fine once Deno
`exports` count as the public surface.

**pkg-doctor: 112 errors, 14 warnings.** 94 `manifest` (66 `deno.json`-only, which it does not read
as a manifest; 28 with none: `tools/project-47..54`, `legacy-marker-heal`, `local-storage`,
`web-fetch`, `rented-gpu`, `corpus-build-snapshot`, `packages/rom-extract`, two empty
`street-smith` folders, ...); 9 `uv-root-dependency` and 8 `uv-source` (tecmo pulls members in
through dependency groups, not root dependencies); 1 `uv-member` (the deliberate exclusion);
`docs`, `tests`, `readme`, `python-layout` warnings. Three workspaces carry both `deno.json` and
`pyproject.toml` (`article-corpus`, `local-paths`, `position-groups`): tecmo's dual-language mirrors
(a TS reader and its Python twin), against the "never both" rule.

**Checks and hooks.** `deno task check` (recursive `deno check apps packages tools`, a MUST),
`lint`, `fmt`, `test`; Python via `deno task lint:py | check:py | test:py` (`uv run --locked
--offline`). `.githooks/pre-commit` runs `deno task check` and `check:py` with `set -eu`:
**blocking**, and AGENTS.md says never `--no-verify`. Its own `tools/code-quality` (long-files,
audit) reports but gates nothing.

**Where it matches the standard** (it is the origin of most of it): tickets with front matter
(`title status track created updated`, plus `owner from labels links`), tracks with a Now, a board,
a daily log with GPU busy lines, conventional commits scoped by package, "formatting is always
safe", no fragile gates, append-only paid labels, `.local`/`.archive` storage, ruff/ty/pytest
under uv, and 29 guard tests whose allowlist only shrinks (`readers_guard_test.ts`: `MAX_ENTRIES =
92`, "Never raise it").

**Where it clashes:**

| tecmo                                                                 | Standard                                                |
| --------------------------------------------------------------------- | ------------------------------------------------------- |
| AGENTS.md 161 lines of MUST/SHOULD, mostly domain rules               | short AGENTS.md, process in skills                      |
| "Do not commit unless the owner asks; the owner's commit session"     | every finish: commit-everything (Haiku)                 |
| blocking pre-commit, never `--no-verify`                              | quiet hooks, never blocking unless `"block": true`      |
| "Do not use Yarn, npm, Vite"                                          | the tools are Yarn/Node packages                        |
| `.devnotes/agents/{tasks/open,parked,done/YYYY-MM}`, no `.devnotes/README.md` | `.devnotes/tickets/{open,parked,closed}`, README |
| 8 nested AGENTS.md (miner rules in `tools/project-*`, `.devnotes/agents/AGENTS.md` 174 lines) | one AGENTS.md (nested ones are allowed, just unused) |
| `*_test.ts` beside source, `mod.ts` entries                           | `tests/` mirroring `src/`, `src/index.ts`               |
| no ownership map, no skills linked                                    | ownership map, `.agents/skills` links                   |

The nested AGENTS.md and the domain MUSTs are real and stay. The commit rule, the hook and the
devnotes layout are owner questions (section 7).

## 2. Loose mode, designed

Same workflow, same tools, one config. Three ideas, smallest first:

1. **A baseline that ratchets** (tecmo's guard-test idea, made general). `code-rules baseline
   --init` records today's findings in `code-rules.baseline.json`, once, at onboarding. A finding
   in the baseline is legacy debt: counted, not failed. Anything new fails as usual: a new file
   is on policy, a baselined file may shrink but not grow, a new deep import in an old file is new.
   `code-rules baseline` (no `--init`) only tightens: it lowers line counts to today's and drops
   fixed entries; it refuses to add one, and the total (`ceiling`) can never go up, like
   `MAX_ENTRIES`. A check never writes the file; the hint says "baseline can tighten by N".
2. **Rules off, with a reason and a ticket.** For practices the repo keeps on purpose, not debt.
   Per rule, scoped to paths (globs), to a workspace kind (`deno`, `py`), or repo-wide. Missing `reason` or `ticket` is a config error;
   a ticket that has moved to closed/done is a warning ("turn the rule back on").
3. **Changed files only.** `--changed [<ref>]` (default: the merge-base with the main branch, plus
   the working tree) and `--staged` (for the hook) report per-file rules only for those files.
   With a baseline this changes nothing about what fails (an untouched file cannot regress); it
   is for speed and short output. Repo-wide rules (cycles, dependency direction, ownership) run
   in full and fail only when the change touches a manifest involved.

```json
{
  "ownershipDoc": "docs/code-organization.md",
  "baseline": "code-rules.baseline.json",
  "off": [
    { "rule": "tests-layout", "kind": "deno", "reason": "Deno *_test.ts beside source", "ticket": "2611DD-deno-to-vite-plus" }
  ],
  "sizeExemptions": {}
}
```

The baseline (generated, sorted, one entry per file so diffs are readable; numbers illustrative):

```json
{
  "created": "2026-11-xx", "ticket": "261106-adoption-tecmo", "ceiling": 1207,
  "files": {
    "tools/local-storage/lifecycle.ts": { "lines": 14259 },
    "apps/scouting-ml-api/src/tecmo_scouting_ml_api/build_scoring.py": {
      "lines": 694, "imports": ["tecmo_scouting_report_mining.pinned_build_models"]
    }
  }
}
```

`sizeExemptions` stay as they are: a decision with a reason (a solver loop). The baseline is debt
with one reason (the onboarding ticket). A repo with no `baseline` and no `off` is strict mode,
today's behaviour; there is no separate `mode` flag.

**Output.** Debt is one line; new work is errors as now:

```text
error file-size     tools/project-47/corpus_smoke.ts  grew 2104 -> 2131 lines (baseline only shrinks)
error file-size     packages/edition/new_thing.ts     512 lines, over the 500-line limit.
code rules: 2 error(s), 3 warning(s); legacy: 1,207 baselined in 694 files (-3, run "code-rules baseline"); 4 rules off.
```

**pkg-doctor**, same shape in `pkg-doctor.json`: `baseline` (workspace + rule pairs; a new
workspace must be on policy) and `off` (rule, paths, reason, ticket). Both tools need **Deno
manifests** first: a folder with `deno.json` is a TS workspace, registered by the root
`deno.json` `workspace` globs, its public surface is `deno.json` `exports` (subpaths included),
and its entry may be `mod.ts`. That is a small change in `workspaces.ts`, not the parked
Deno-first variant ([261106-standards-deno-first-variant](../../tickets/parked/261106-standards-deno-first-variant.md)).

**Hooks** (`vibes-hooks.json`, existing keys): `gates` set to the repo's own commands (here
`deno task check`, `deno task check:py`, and `code-rules --staged`), `block` per gate, and a new
`runner` for `install` so the hook scripts call the tools without Yarn (section 4). Formatting
(`deno fmt`, `ruff format`) via the existing `format` key.

## 3. Refactor boundaries for tecmo

Everything is under the baseline; the boundaries say where rules go off and what gets a ticket.
Ticket ids are tecmo's (`2611DD-slug`), on a new tecmo track `standard`.

| Area                                                                                                  | Mode                                             | Rules off (reason)                                                                                               | Ticket (status)                                                                                                 |
| ----------------------------------------------------------------------------------------------------- | ------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| ~60 small Deno packages and tools (`source-*`, `ratings`, `edition`, `rom-*`, `nes-*`, `player-data`, `lru-cache`, `code-quality`, `web-fetch`, ...); Python `local-paths`, `position-groups`, `player-appearance` | on policy: 0-3 baselined files each              | Deno-wide only (below)                                                                                           | none                                                                                                            |
| Deno workspaces, repo-wide                                                                            | loose                                            | `tests-layout` (`*_test.ts` is Deno convention; `mod.ts` needs nothing: it is a Deno member's entry)              | "tecmo onto Yarn + Vite+ (Deno off)" (parked; reopen: owner calls the Deno move, or Deno breaks a check)        |
| `article-corpus`, `local-paths`, `position-groups`                                                    | loose                                            | `manifest` both (dual-language mirrors AGENTS.md requires)                                                       | "Split the dual-language packages" (parked; reopen: the package is next restructured)                           |
| `tools/embedding-gemma2-runtime`                                                                      | loose                                            | `uv-member` (own lock, transformers >= 5.19)                                                                     | none: a permanent exemption, reason in config                                                                   |
| uv registration, repo-wide                                                                            | fix, not off                                     | -                                                                                                                | step 4: `pkg-doctor fix` adds root deps and sources (17 findings)                                               |
| `tools/scouting-report-mining` (455k lines)                                                           | loose: baseline (481 files), new modules on policy | none                                                                                                             | "Split scouting-report-mining by domain" (parked, broad; reopen: a v9 track takes a module, or one grows past its baseline) |
| `tools/project-47..54`, `corpus-build-snapshot`, loose `tools/*.ts`                                   | loose                                            | `manifest` (script folders under the root Deno config)                                                           | "Project folders: archive the finished, give the live a manifest" (parked; reopen: football-scans' documents land, project-47's layout studies retire) |
| `apps/scouting-identity-astro` (84k)                                                                  | loose: baseline                                  | none                                                                                                             | "Split the Astro app's feature services" (parked; reopen: a feature is next changed beyond a fix)               |
| `packages/player-ratings-ml`, `unified-player-data`, `scouting-layout-models`, `scouting-marker-healing` | loose: baseline                               | none                                                                                                             | one per package, "Bring <package> under 500" (parked; reopen: next feature there)                                |
| Python deep imports and undeclared deps (206)                                                         | loose: baseline                                  | none (the rule agrees with tecmo's "only through selectors" MUSTs)                                               | "Python public surfaces: article-corpus, scouting-report-mining, player-ratings-ml" (open, small, first burn-down) |
| `article-corpus` -> tool, `scouting-ml-api` -> tool                                                   | loose: baseline                                  | none                                                                                                             | "Move shared mining code out of the tool into packages" (parked; reopen: v9 layout handover to football-scans)  |
| `tools/local-storage/lifecycle.ts` (14,259)                                                           | loose: baseline                                  | none                                                                                                             | "Split lifecycle.ts" (open, owner: archiver track; the single worst file, live code)                            |
| **Archive:** `tools/legacy-marker-heal` (parked heal tools), later `scouting-marker-healing`          | -                                                | -                                                                                                                | "Archive the Marker heal tools" (parked; reopen: v8.x retired and v9 reads Paddle blocks)                        |
| **Delete:** `packages/source-street-smith`, `tools/street-smith` (empty, untracked)                   | -                                                | -                                                                                                                | none: `rmdir` at step 4                                                                                         |
| **Ask:** ROM-era packages untouched since July (`apps/tecmo-super-bowl`, `nes-*`, `preview-protocol`, `rom-*`); `apps/scouting-block-flow` and `packages/scouting-layout-geometry` (3-4 files, August) | on policy           | -                                                                                                                | owner question 6                                                                                                |

## 4. The toolchain question

The tools are Node packages in vibes-repo; tecmo has no Yarn and its AGENTS.md says not to use it.

| Option                                                                                   | Works today | Cost                                                                                                         |
| ---------------------------------------------------------------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------ |
| A. Root `package.json` + Yarn for the tools only                                         | no          | Yarn and Deno (`nodeModulesDir: auto`) would fight over `node_modules`; switching to `manual` (football-scans' way) moves the Astro app's deps under Yarn: a repo job, and it breaks a MUST |
| **B. Node from the vibes-repo path, wrapped in deno tasks**                              | **yes** (pkg-doctor ran this way for this survey) | needs `~/projects/vibes-repo` checked out with `yarn` run (it is: the skills link there); tracks vibes-repo `main` live, as `yarn link` does in football-scans |
| C. `deno run -A` on the TS from the path                                                 | untested    | Deno resolving vibes-repo's npm deps (gunshi) is unproven; nothing gained over B                               |
| D. Global install (`npm i -g` from a tag)                                                | yes         | an install step per release, drift between machines and repos                                                 |

**Recommend B:** `"check:rules": "node $HOME/projects/vibes-repo/packages/code-rules/src/cli.ts"`
and `"check:packages"` the same for pkg-doctor, and `vibes-hooks install --runner node` so the hook
scripts call the same path. Node 24 strips types; tecmo already pins Node 24.11.1. Cost to tecmo's
agents: two task names in "Verify before finishing", no new installs, no Yarn. The move off Deno
(owner, 2026-11-06: "deno is deprecated") is the parked "tecmo onto Yarn + Vite+" ticket; when it
unparks, B becomes the normal `yarn link`.

## 5. Onboarding steps

Ordered so the legacy clean-up blocks nothing: steps 1-3 need no tool work, 4-5 need the
legacy-mode tools, 6-7 are the burn-down. "Repo job" means announced in tecmo's daily log
(`- REPO JOB: <what>, HH:MM, about N min.` and a done line), run when tecmo's log shows no live
edits in the files touched.

| #   | Step                                                                                                                                                                                                                                                                                                                                                                                                       | Repo job in tecmo                                    |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| 0   | vibes-repo: the legacy-mode tool work (Deno manifests, baseline, `off`, `--changed/--staged`, hooks `runner`), after the CLI framework lands                                                                                                                                                                                                                                                                | no (vibes-repo only)                                 |
| 1   | Link the skills (`docs/adopting.md` step 1). `.claude/` holds only `frontend-design/`, settings and worktrees; `.claude/skills` does not exist, so the standard link fits                                                                                                                                                                                              | no: additive, one commit, a log line                 |
| 2   | Devnotes: keep `.devnotes/agents/` (700 tickets, cross-links). Add `.devnotes/README.md` (board-upkeep reads it first) declaring the layout: `agents/board.md`, `agents/tracks/`, `agents/tasks/{open,parked,done/YYYY-MM}`, `agents/log/`; work-loop's devnotes reference learns "a repo may declare its layout". New track `standard`                                                                        | no: additive                                         |
| 3   | AGENTS.md merge: the vibes header on top (Start here, How we work here, Packages pointer, Layout, Toolchain, Commands, the "Not Claude?" note), then **Domain rules (MUST)** carried word for word: Dependencies, Astro/Vite, shared code in packages, recursive check, `.local`, Network, Same person, Teams, Colleges, Printed names, fragile gates, paid labels, unified data, magazine text, article corpus, embeddings, hosted reviewers; SHOULDs as they are. Dropped as now in skills: formatting (work-loop), the commit rule (if question 1 goes that way), "Verify before finishing" becomes the Commands table. Nested AGENTS.md stay. Ownership map goes in `docs/code-organization.md` (103 rows; `ownershipDoc`) | yes: every agent reads it; about 20 min, owner skims the diff |
| 4   | Tools in loose mode: `code-rules.json`, `pkg-doctor.json`, the two deno tasks, `pkg-doctor fix --rule uv-member` for the 17 uv registration findings (plain `fix` also moves stray tests) (touches root `pyproject.toml` and `uv.lock`), `rmdir` the empty street-smith folders, then `code-rules baseline --init` and the pkg-doctor baseline on a quiet tree (a file growing mid-flight would be baselined at its new size, harmless, or fail its agent's next commit) | yes: about 15 min; touches `deno.json` and `pyproject.toml`, which others edit often |
| 5   | Hooks: `vibes-hooks install --runner node` with gates `deno task check`, `deno task check:py` (blocking, as today, per question 2) and `code-rules --staged` (quiet). Time the two deno gates first: the default budget is 60 s. Post-commit formatting commits (`style: format`) match tecmo's formatting MUST; no `.changeset/`, so no changeset pass                                                       | yes: every commit goes through it; about 10 min      |
| 6   | File the section-3 tickets in tecmo (board-upkeep, Sonnet) and the open small ones first: Python public surfaces, `lifecycle.ts`                                                                                                                                                                                                                                                                         | no                                                   |
| 7   | Burn-down by touch: the baseline polices every edit; `code-rules baseline` tightens at each finish (commit-everything can run it); broad parked tickets wait for their reopen conditions                                                                                                                                                                                                                  | no                                                   |

After step 3, tecmo runs the normal work loop. After step 5 it is policed. Nothing waits on a split.

## 6. Built: tecmo's numbers with the tools (2026-11-07)

Loose mode landed in code-rules, pkg-doctor and vibes-hooks
([261106-standards-legacy-mode](../../tickets/closed/261106-standards-legacy-mode.md)). Run from
vibes-repo against tecmo at `7ba60229` (plus 107 uncommitted paths in its tree), read-only:
configs and baselines in a scratch folder through `--config`; tecmo's `git status` was the same
before and after.

**code-rules, strict** (Deno members and manifest-less folders now seen): **1,438 errors, 671
warnings**, up from 505/277. 1.8 s for the whole repo.

| Rule                   | Errors | Warnings | Note                                                                                           |
| ---------------------- | -----: | -------: | ---------------------------------------------------------------------------------------------- |
| `file-size`            |    564 |      473 | every tracked file over 500 under `apps/ packages/ tools/` (561) plus 3 untracked new ones; the line scan's other 10 sit outside workspaces (`archive/` 8, `.devnotes/` 1, a loose `tools/*.ts` 1) |
| `import-boundary`      |    870 |          | 553 relative imports out of a workspace (`../../packages/...`), 290 deep, 27 undeclared (Python) |
| `dependency-direction` |      4 |          | `scouting-ml-api` and `article-corpus` on the tool `scouting-report-mining`; two cycles (`player-identity` <-> `roster-sources`, `scouting-report-mining` <-> `article-corpus`) |
| `ownership-map`        |        |      103 | no map yet (step 3 adds it)                                                                     |
| `re-exports`           |        |       93 | mostly `mod.ts` with code in it                                                                 |
| `single-module-folder` |        |        2 |                                                                                                |

**code-rules, loose:** `baseline --init` records **2,109 entries in 1,373 paths** (`ceiling`
2109; 1,037 line counts, 564 of them over 500; 1,072 findings), 188 KB. With it the check is
`code rules: ok; legacy: 2,109 baselined in 1,373 files`, exit 0. Taken after step 3, the 103
ownership-map entries are gone (about 2,006). No code-rules `off` entries are needed: `mod.ts`
counts as an entry, Deno `exports` subpaths are public. `--changed HEAD~20` (209 files) and
`--staged` take the same 1.5-1.8 s (the scan is whole-repo; only the output narrows), inside the
hook's 60 s budget.

**pkg-doctor, strict:** **49 errors, 151 warnings** (was 112/14: the 66 Deno members are now
workspaces, so their `manifest` errors became ordinary docs/tests warnings). Errors: `manifest`
31 (28 folders with no manifest, 3 dual-language), `uv-root-dependency` 9, `uv-source` 8,
`uv-member` 1. Warnings: `docs` 73, `tests-layout` 53, `tests` 15, `readme` 9, `python-layout` 1.
No `deno-workspace` or `deno-exports` findings: every member is covered and exports. 0.13 s.

**pkg-doctor, loose:** with the section-3 `off` entries (4: `tests-layout` for `kind: deno`;
`manifest` for the three dual-language packages; `manifest` for `tools/project-*` and
`corpus-build-snapshot`; `uv-member` for `embedding-gemma2-runtime`) 64 findings are off, and
`baseline --init` records **136 findings in 94 workspaces**: `pkg-doctor: ok; legacy: 136
baselined in 94 workspaces; 4 rule(s) off (64 finding(s))`. After step 4's `pkg-doctor fix` the
17 uv findings leave it (about 119).

What the build changed from section 2: the `off` ticket is required even for a permanent
exemption (the embedding runtime points at the onboarding ticket, where the decision is
recorded); `node-entry` does not apply to Deno members (they get `deno-exports`); git-ignored
files are skipped (tecmo's built `public/client.js`); a renamed file is new to the baseline.

## 7. Open questions for the owner

1. **Commits.** tecmo: "Do not commit unless the owner asks"; the standard commits at every finish
   (commit-everything, Haiku). *Recommend:* switch to commit-everything; the owner's commit session
   becomes the fallback. The output is the same atomic-by-package history.
2. **Blocking hook.** tecmo blocks on `deno task check` with many agents in one tree; the standard
   is quiet. *Recommend:* keep the two deno gates `"block": true` in tecmo (vibes-hooks supports it),
   rules gate quiet; revisit after a week of loose mode. The parked blocking-hooks ticket is about
   PR ceremony, not this.
3. **Devnotes layout.** *Recommend:* keep `.devnotes/agents/`, declare it in `.devnotes/README.md`;
   no move of 700 tickets.
4. **Deno.** *Recommend:* stay on Deno for onboarding, tools by Node path (section 4); park the Yarn
   + Vite+ move with a reopen condition.
5. **Python deep imports (179).** Baseline them (police new ones) or turn the rule off?
   *Recommend:* baseline; it agrees with tecmo's own "only through selectors" rules.
6. **Archive and delete.** *Recommend:* delete the two empty street-smith folders at step 4; archive
   `legacy-marker-heal` when v8.x retires; keep the ROM-era packages (small, on policy, the repo's
   namesake); ask whether `apps/scouting-block-flow` and `packages/scouting-layout-geometry` are
   superseded by the Astro app's block-flow feature.
7. **Who runs it.** *Recommend:* a vibes-repo agent builds the tools (step 0) and drives steps 1-5 in
   tecmo as repo jobs; tecmo's own tracks own the burn-down tickets.
