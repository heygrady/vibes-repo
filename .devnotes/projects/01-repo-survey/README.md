# 01 Repo survey

Read-only survey, 2026-11-06, of every git repo under `~/projects` and `~/projects/_fun` except
stock-vibes, football-scans and vibes-repo. Question: what have the other repos solved that the
skills do not cover, and where do they disagree with a skill?

Method: read each repo's root files, agent docs, `.claude/skills`, devnotes/docs layout and
`git log`; ran `pkg-doctor` and `code-rules` from each root (counts below are the tail line of each
run). Nothing in the surveyed repos was modified. tecmo-super-bowl was only skimmed (AGENTS.md,
devnotes layout).

Caveat on counts: both tools assume this standard's layout (`packages/`, `src/`, an ownership map
in `AGENTS.md`), so older Turbo/Biome repos mostly report "no ownership row / no tests folder"
warnings, and `code-rules` counts oversized files (many are genuine, e.g. tone-studio 117).

## Table

| Repo | Last commit | Toolchain | Agent docs / skills | Tracking | pkg-doctor E/W | code-rules E/W | Call |
| --- | --- | --- | --- | --- | --- | --- | --- |
| tone-studio | 2026-06-30 | Yarn 4, Turbo, Biome, tsgo, SWC, Changesets, Volta | CLAUDE.md 89 lines (router) + AGENTS.md/GEMINI.md 2-line pointers, per-package stubs; skills work-session, spike-workflow, create-package, release-workflow, skill-creator | `.devnotes/<project>/phase/SCOPE+SESSION_NN`, spikes, ADRs in `docs/architecture/adr` | 0/11 | 117/194 | later (mine for ideas now) |
| neat-js | 2026-08-03 | Yarn 4, Turbo, Biome, tsgo, SWC, Vitest, Beachball, Volta | AGENTS.md 144 lines; skill neat-publish | `.devnotes/<topic>/SCOPE+SESSION_NN`, scattered research files | 1/50 | 67/156 | later |
| hexagonoids | 2026-07-01 | Yarn 4, Turbo, Biome, Changesets, Volta | CLAUDE.md 58 (workspace list + command table); skills agent-browser, hexagonoids-publish, monorepo, tone-instrument | `.devlogs/<topic>`, `.work-session` | 0/20 | 37/93 | later |
| blog | 2026-07-01 | Yarn 4, Turbo, Biome (+legacy ESLint), Vite+ templates, Deno templates | CLAUDE.md 76; AGENTS.md 3 lines; GEMINI.md; skill blog-publish | `.devnotes/<topic>`, `devlogs/` | 3/10 | 7/24 | leave (content site; pkg templates are the interesting part) |
| oni-build-hub | 2026-04-05 | Yarn 4, Turbo, Biome, Changesets | CLAUDE.md 191 + AGENT.md; no skills | `.devnotes/<topic>` | 1/15 | 13/17 | later |
| hex-world-game | 2026-08-31 | Yarn 4 + uv hybrid, Vite+, TS 7, Deno, Astro/FastAPI | no agent docs; `docs/index.md`, `docs/repo/setup-log` | `.devnotes/issues/NNNN/`, scratch.md | 3/9 | 6/14 | adopt now (already near-standard rigging) |
| text-geometry | 2026-11-04 | same hybrid, Vite+ pin (volta migrated to `.node-version`) | none; `docs/index.md`, setup-log | `.devnotes/issues/0001` | 3/4 | 0/5 | adopt now (cheapest; it is the template origin) |
| mathquiz | 2026-09-20 | same hybrid + Playwright | none; `docs/index.md` | `.devnotes/notes-NN.md`, math-buddies | 2/4 | 13/16 | adopt now |
| world-game-design | 2026-09-09 | Yarn 4 + Deno, Astro Starlight | AGENTS.md 149 (spec standards, checklist) | `.devnotes/issues`, scratch.md | 1/4 | 0/3 | adopt now (docs repo; skip code skills) |
| webgpu-torch-experiment | 2026-10-07 | Yarn 4 + Deno + uv, Vite+ | AGENTS.md 52 + `.devnotes/AGENTS.md`; no skills but five primers | `.devnotes/tasks/{open,parked,closed}`, board, `projects/NN`, receipts | 4/13 | 12/20 | adopt now (closest relative; contributes most) |
| tecmo-super-bowl | 2026-11-05 | Deno + uv (no Yarn), `.githooks` pre-commit | AGENTS.md 161 (MUST/SHOULD), nested AGENTS.md; no skills | `.devnotes/agents/{board,tracks,tasks,log,sessions}` | 112/5 | 505/277 | leave (the origin of the standard; football-scans is its sibling) |
| zelda-characters | 2026-07-12 | Yarn 4 + uv, Vite | none | none | 11/4 | 2/4 | leave |
| rom-fun | 2026-07-16 | uv only | none | `notes/`, `plan/` | 6/1 | 18/17 | leave |
| des-hyperneat | 2021-11-23 | Rust | none | none | ok | ok | leave (dormant, not TS/py) |
| nflverse-players | 2026-11-02 | R package | none | none | ok | ok | leave |
| hexagon-globe-demo | 2025-06-19 | Yarn 4 | none | none | 1/0 | ok | leave (one-commit demo) |

## Ideas worth borrowing

1. **Finish pipeline with receipts** - webgpu-torch-experiment `docs/agent-workflow.md`,
   `.devnotes/agents/{finishing,checks,commit}-primer.md`, `handoff-template.md`, `agents/receipts/`.
   Implementation, finishing, checks, commit as sequential delegated stages; the checks stage
   records exact commands, exit status and a tree identity (diff digest) so a commit agent knows
   what was verified, and flags earlier uncovered work. Would change: work-loop (the optional
   "rework" step) and commit-everything (what it trusts). Recommend: borrow the tree-identity line
   and the "uncovered work inventory" in the handoff; do not adopt the three-agent chain (principles
   say one Haiku commit pass). Ticket: small.
2. **Structure guard as a repo check** - webgpu `tools/code-management/structure.ts` run by
   `yarn check:structure` ("no source-size exceptions"); tone-studio `scripts/find_long_files.py`.
   Same idea as code-rules but wired into `yarn check`. Would change: toolchain (root `check`
   should run code-rules) and package-create (new package gets it for free). Recommend: confirm
   football-scans/vibes root `check` calls code-rules; otherwise ticket it.
3. **Task lifecycle as folders with a status vocabulary** - webgpu `.devnotes/AGENTS.md`:
   `tasks/{open,parked,closed}`, `Status: queued|in progress|blocked|review`, closed
   `completed|cancelled|superseded`, "reuse matching tasks, do not file parallel tickets",
   `YYMMDD-pNN-slug` ids, updated-date field. Compare tecmo's `tasks/done/<YYYY-MM>/` and
   `parked/`. Would change: board-upkeep (add parked state, the "cancelled/superseded is not
   completed" distinction, duplicate-check rule). Recommend: borrow parked + superseded + the
   reuse-first rule; check board-upkeep already has them.
4. **Dependency-order Stop rule for side quests** - webgpu AGENTS.md: "File discoveries and side
   quests as linked tasks; continue the primary objective unless the discovery blocks it."
   Would change: work-loop (one sentence). Recommend: borrow.
5. **Storage rules with symlink preflight** - webgpu AGENTS.md "Workspace and storage" and tecmo
   MUST list: resolve symlink targets before write/move/delete; an unmounted archive is a blocker,
   never a reason to write onto the local disk; verify copies before deleting sources; guard test
   that fails on `.local` literals pointing at Archive (tecmo
   `packages/local-paths/local_roots_guard_test.ts`). Would change: toolchain (the `.local/.archive`
   layout section) and principles ("destroy what cannot be rebuilt" stop). Recommend: borrow the
   three rules; the guard test is repo-specific.
6. **Guard tests that pin a single reader** - tecmo AGENTS.md ("Printed names", "Colleges", "Article
   corpus": `*_guard_test.ts` fails on a new direct reader, allowlist only shrinks). A way to
   enforce "imports go to the owner" per domain beyond the generic code-rules. Would change:
   code-organization (a "when a rule matters, add a ratcheting guard test" paragraph) and possibly a
   code-rules `--guard` mode. Recommend: borrow as guidance, no tool yet.
7. **Fragile-gates rule** - tecmo AGENTS.md: checks fail only on real damage to data, never on
   mtimes, paths or hashes; log those as provenance. Matches principles "checks fail only on what
   is always wrong". Would change: principles/code-organization (cite it). Recommend: add to
   field-notes; already aligned.
8. **Append-only ledgers for paid/hand labels** - tecmo "Paid labels are kept". Not a skill, but a
   stop condition ("destroys what cannot be rebuilt"). Recommend: add to principles as the example.
9. **Thin agent stubs per package with "What's here"** - tone-studio `docs/conventions/CLAUDE_FILES.md`
   and `packages/*/CLAUDE.md` (10-15 line capability preview + charter link; AGENTS/GEMINI
   one-line pointers). Would change: package-create/package-doctor (README vs stub: does the
   standard want a per-package agent stub?). Recommend: ticket a decision; the capability preview
   is valuable for "check before reimplementing", but package README already covers it. Prefer a
   "What's here" section in README over extra files, and skip GEMINI.md.
10. **Scope/session documents** - tone-studio `docs/conventions/SCOPED_SESSIONS.md`, skill
    `work-session`, `spike-workflow` (`SPIKE_NN.md`, `PLAN_SUMMARY.md`), neat-js
    `.devnotes/profiling/SCOPE.md + SESSION_01..07`. SCOPE has mandatory "What we're NOT doing";
    SESSION is a self-contained 1-3 commit plan. Our tickets+tracks cover the same ground, but
    SCOPE's non-goals section and the self-contained session brief are good for large work.
    Would change: work-loop (planning large work) and board-upkeep (ticket template: add
    "Not doing"). Recommend: borrow "Not doing" and a brief template; do not adopt the files.
11. **Spike document shape** - tone-studio spike-workflow: Goal, Root cause, Fixes applied, Remaining,
    Debug logging; learnings promoted into NOTES. Would change: a new small skill or a section in
    work-loop for investigation tickets. Recommend: add as a ticket template, not a skill.
12. **ADRs** - tone-studio `docs/architecture/adr/0001..0010+`. Our decisions live in ticket logs and
    field notes. Recommend: only if a repo grows durable architectural decisions; otherwise drop.
13. **create-package scaffolding from templates with `--dry-run --list-templates`** - tone-studio
    `scripts/create-package`, blog `templates/`. Our `pkg-doctor new` is equivalent; check it has
    `--dry-run` and `--list-templates`. Recommend: confirm parity, ticket gaps.
14. **Scripted commit helper** - tone-studio `yarn work-session commit --auto --dry-run` (Claude
    plans atomic commits, previews, pushes). Superseded by commit-everything; the `--dry-run` plan
    preview is the only novel part. Drop, note as field note.
15. **Release workflow as phased state machine** - tone-studio
    `.claude/skills/release-workflow/scripts/check-status.js` (states no_pr, pr_open,
    version_pr_open, publish_in_progress...), "pause between phases". Relevant only to repos that
    publish (neat-js Beachball, hexagonoids/blog Changesets). The standard is local-first, so this
    is the future "GitHub mode" skill. Recommend: park as a ticket "release skill (opt-in)";
    neat-js `neat-publish` is the other input.
16. **Run-from-root, never `cd`, and quiet output tiers** - neat-js AGENTS.md ("Why not cd",
    `yarn <script>` errors-only vs `yarn workspace` full vs `yarn turbo` verbose). Our toolchain
    skill has root commands; the errors-only tier is a nice agent ergonomics rule. Recommend: borrow
    the "quiet by default" line and the no-`cd` rationale in toolchain.
17. **Biome-style "write it right the first time" rules list** - neat-js AGENTS.md TypeScript Rules
    (no `!`, no `any`, fix warnings don't add them), `.devnotes/no-explicit-any/` burn-down logs.
    Vite+ oxlint covers similar rules; recommend adding "new code must not add warnings" to
    work-loop's check step.
18. **Worktree as nested sibling repo** - neat-js `.worktrees/hexagonoids-lamarkian` (a different
    repo checked out inside) with its own CLAUDE.md. Conflicts with "one hot branch" only in
    spirit; useful for cross-repo work. Recommend: field note on cross-repo coordination; compare
    tecmo/football-scans' daily-log coordination (already the better answer).
19. **Docs-site repo standards** - world-game-design AGENTS.md (GDD/SRS/lifecycle/SpecVer
    guidelines, `[REQ-SUBSYSTEM-NNN]` tags, verification checklist that includes "synchronized
    metadata" when adding a doc). Not for code skills. Recommend: leave in that repo; the
    "metadata registry must be updated with every new doc" checklist is a nice pattern for
    package-doctor's ownership-map row.
20. **Runtime-boundary and async rules** - webgpu AGENTS.md (core vs platform dirs, no implicit
    polyfills, aligned Deno/npm export maps, async by default, one worker runtime). Domain-specific;
    only the "`src/core` portable + `src/platform` adapters" split and "Deno/npm exports stay
    aligned" belong in code-organization. Recommend: add both as optional guidance.
21. **Pre-commit hook enforcing checks** - tecmo `.githooks` (runs `deno task check` and `check:py`,
    "never --no-verify"); neat-js/blog/oni Husky + commitlint + lint-staged. Our standard has no hook
    story. Recommend: ticket toolchain to offer an opt-in `.githooks` pre-commit that runs
    `yarn check`; skip commitlint (agents write conventional commits; conflicts with "fix it and
    keep going" if the hook blocks a commit-everything pass).
22. **Primers for recurring agent jobs** - tecmo `.devnotes/*-primer.md` (gpu-host, local-storage,
    task-triage, llm-review, model-rig, feature-docs) and webgpu `agents/*-primer.md`. Same as our
    skills but repo-local. Recommend: note in docs/adopting.md that repo-specific procedures go in
    primers beside the skills, and skills should reference them rather than duplicate.
23. **Hot-prompts file** - tone-studio `.devnotes/hot-prompts.md` (reusable prompts the owner pastes:
    research-only helper, "think like a SolidJS expert", "commit by package and push"). Recommend:
    a `.devnotes/prompts.md` convention is cheap; ticket as optional.
24. **Metadata-light issues folder** - hex-world-game/text-geometry/world-game-design
    `.devnotes/issues/NNNN/` plus `docs/repo/setup-log`. The setup-log (what was bootstrapped, in
    order) is a nice record when adopting; adopting.md could ask for one. Recommend: borrow as
    "adoption log".

## Owner decisions (2026-11-06)

Filter: "ticket the ones that are in line with our philosophy and are clearly additive and good common sense to adopt and inline with broader community concensus of process that works. Park the idea that are good as optional clamps that make more sense once your strap on a collaboration platfom like github and additional developers requiring a pr ceremony." Tests: "effective documentation -- capture enough that it's useful"; "avoid tedium and pointless ceremony for no one -- don't add ceremony where we write something no one will ever care to read"; "embrace what helps -- if traceability is easy and helpful then add that in; if it's noisy and wasteful then delete it or skip it."

**Ticketed (all closed 2026-11-07):** idea 3 [ticket lifecycle](../../tickets/closed/261106-standards-ticket-lifecycle.md); 4 [side-quest rule](../../tickets/closed/261106-standards-side-quest-rule.md); 5 [storage safety](../../tickets/closed/261106-standards-storage-safety.md); 6 [guard tests](../../tickets/closed/261106-standards-ratcheting-guard-tests.md); 7 and 8 [fragile gates, ledgers](../../tickets/closed/261106-standards-fragile-gates-ledgers.md); 10 and 11 [template additions](../../tickets/closed/261106-standards-ticket-template-additions.md); 9 [README What's here](../../tickets/closed/261106-standards-readme-whats-here.md); 1, easy part only, [tree identity](../../tickets/closed/261106-standards-tree-identity-report.md); [text-geometry as the template](../../tickets/closed/261106-adoption-text-geometry-template.md) (folds in idea 13, `pkg-doctor new --dry-run` and template listing).

**Parked (with reopen conditions):** [blocking hooks and PR ceremony](../../tickets/parked/261106-standards-blocking-hooks-pr-ceremony.md), [feature branches in publish](../../tickets/parked/261106-standards-feature-branches-publish.md), [Deno-first variant](../../tickets/parked/261106-standards-deno-first-variant.md), [ADRs](../../tickets/parked/261106-standards-adrs.md) (idea 12).

**Recorded, no ticket:**
- Adopt later, only these are published and maintained by the owner: neat-js, hexagonoids, blog. Owner: "Only neat-js, hexagonoids and blog are considered published and maintained by me." The others onboard "as we re-activate them".
- tecmo-super-bowl is "likely a next target but there are some violations in legacy code that will need some dedicated attention and planning and decisions about how to clean house." Not now.
- Published TypeScript packages export `dist/`: "typescript package need this when they end up in a package registry or publish to the web. neat-js is a prime example." pkg-doctor already allows it (done).
- Dropped: the three-agent finish chain and the scripted commit helper (ideas 1 and 14, superseded by commit-everything); the release state machine (idea 15) is covered by `packages/publish` and the publish skill.
- Already done: idea 2 (code-rules runs in `yarn check`).

## Contradictions

- **Branching and pushing.** tone-studio's work-session and release-workflow assume feature
  branches, PRs, `--push` default true, and "pause and wait for user direction" between phases;
  hexagonoids/blog/neat-js `*-publish` skills do the same; neat-js hooks block commits to `main`.
  The standard says one hot branch, local first, push only as backup, no approval rounds. The
  standard is right for solo work; the phased release skill is right only for published packages
  (see idea 15, opt-in). neat-js's pre-commit block on `main` would break commit-everything on the
  trunk: remove or exempt when adopting.
- **Commit gating hooks.** neat-js/blog/hexagonoids/oni run commitlint and type-check on staged
  packages in a Husky hook, which can fail a commit-everything pass over other agents' broken
  files. Principles say fix honestly and keep going; but a hook that fails the pass is stronger
  than the standard when the hook is fast. Prefer: hook runs format only, `check` stays a
  separate step (our view), unless the repo has no collaborators and wants the safety net (tecmo
  accepts a full check in hook; football-scans does not).
- **Commit agent scope.** webgpu's commit agent "reviews and commits all pending work", with a
  sequential finishing and checks agent before it, vs commit-everything's single Haiku at low
  effort under a "good-enough" contract. Same intent, heavier ceremony. The standard's lighter
  version fits the principles; webgpu's receipts are better evidence when GPU or paid work is
  involved.
- **Task states.** webgpu has `Status: review` and an explicit `parked` folder with a reopen
  condition; tecmo moves closed tickets to `done/<YYYY-MM>/`. If board-upkeep lacks either, those
  are better than closing-in-place.
- **Agent files.** tone-studio treats AGENTS.md as a 2-line pointer and CLAUDE.md as the router, with
  GEMINI.md too; neat-js/webgpu/world-game-design/tecmo put the rules in AGENTS.md. The standard
  (football-scans) uses AGENTS.md as the source with CLAUDE.md including it. AGENTS.md as source is
  better (works for Codex and Gemini without three files).
- **Where rules live.** tone-studio forbids rules in agent stubs ("Docs-First", rules in `docs/`);
  the standard keeps rules in AGENTS.md and skills. For a 5-package repo the extra indirection costs
  more than it saves; for a repo with many conventions it is better. Keep AGENTS.md short and link
  out, which is already the standard.
- **Ownership map location.** pkg-doctor and code-rules point at `AGENTS.md` or
  `docs/code-organization.md` depending on repo; hexagonoids, hex-world-game, mathquiz etc. have no
  such doc, so the tool's hint ("docs/code-organization.md") sends agents to a file that does not
  exist. Make the hint name the actual file or the tool create it.
- **Toolchain.** tecmo is Deno-only and says "Do not use Yarn, npm, Vite" (and keeps `deno fmt`),
  webgpu says "Do not introduce competing Deno formatting rules" (Vite+ formats). The toolchain
  skill (Yarn + Vite+ + uv) matches webgpu, not tecmo. tecmo's choice is deliberate (Astro/Deno
  stack); decide whether toolchain documents "Deno-first variant" or lists it as out of scope.
- **Never `npx`.** tone-studio forbids `npx`/`yarn turbo` outside workspaces; the standard uses
  `vp`/`yarn`. Compatible.
- **Package scope.** tone-studio/neat-js/hexagonoids use `@heygrady/*` or `@neat-evolution/*` npm
  scopes with published `dist/` builds (SWC + tsgo); the standard exports `./src/index.ts`
  directly with no build. The standard is better for private monorepos; published libraries
  (neat-js) need a build, so package-doctor should treat `build` as optional when `publishConfig`
  exists.
- **Tests folder.** pkg-doctor warns "no tests/ folder" where repos colocate or use `test/`
  (tone-studio packages use `test/`, hexagon repos have none for several). Treat `test/` and
  colocated `*.test.ts` as valid.

## Adoption order

1. **text-geometry** (0 code-rules errors, 3 pkg-doctor errors, tiny; tool-template origin).
   Use it to prove `adopting.md` end to end and to fix the "docs/code-organization.md" hint.
2. **hex-world-game** and **mathquiz** (same hybrid rigging; add AGENTS.md, `.devnotes` with
   board and tickets from `issues/NNNN`, ownership map; split the few oversized files).
3. **webgpu-torch-experiment** (already has tasks/board/primers/structure guard; migrate task
   states to the standard's tickets and tracks, keep receipts and primers; resolve 4
   pkg-doctor errors). Also the biggest source of borrowed ideas, so do the idea tickets first.
4. **world-game-design** (docs repo: add `.devnotes` and board, keep its spec standards; code
   skills mostly not applicable; fix design-docs README).
5. **tone-studio** (117 code-rules errors; large burn-down via split-file as repo jobs; replace
   work-session/release-workflow with work-loop/commit-everything; keep conventions docs and
   per-package stubs if idea 9 is accepted). Then **neat-js** (67 errors; migrate Turbo/Biome or keep
   and document as a variant; its `.devnotes` SCOPE/SESSION folders convert to tracks) and
   **hexagonoids** (same shape as neat-js; shares tournament-strategy with it).
6. **oni-build-hub**, **blog** only when active again.
7. **tecmo-super-bowl**: leave. It is the origin (tracks, board, daily log, ownership); its 112
   pkg-doctor and 505 code-rules errors are structural (Deno-only, big files) and a migration
   would be disruptive. Revisit after football-scans has settled the block-store split.
8. **zelda-characters, rom-fun, hexagon-globe-demo, des-hyperneat, nflverse-players**: leave.
