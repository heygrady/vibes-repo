# The AGENTS.md template

Copy everything inside the fence, fill the `<placeholders>`, and delete what the repo does not
have (no Python: drop the `:py` rows; no apps: drop `dev`). vibes-repo-example's `AGENTS.md` is this
template filled in. Keep the section names, so every repo reads the same.

````markdown
# <repo>

<What the repo is and what it produces, in two to four lines.> <Backup: "Pushed to GitHub as a
backup (the hot branch, `<type>/<slug>`, by `vibes-flow commit --apply`; `main` only by merge);
no PRs or issues." or "No remote: nothing is pushed.">

## How work moves

- **Tracks and tickets.** `.devnotes/board.md` is open work at a glance. Each track
  (`.devnotes/tracks/<track>.md`) has a Now saying what is in flight; tickets are in
  `.devnotes/tickets/{open,parked,closed}/`; the day's log is `.devnotes/log/<YYYY-MM-DD>.md`.
  `.devnotes/README.md` says how they work here. A track is an area of work, not an agent: any
  agent may pick one up. A ticket is open (to do), parked (waiting on something, with the reason
  in it) or closed (done, or dropped with a line saying why).
- **Every task runs the `work-loop` skill**, from ticket to final report. The hot branch is the
  one feature branch checked out (`<type>/<slug>`; `main` moves only by merge): `git add` and
  `git commit` are all you need. Big changes (a split, a move, a rename
  across the repo) are repo jobs: log `- REPO JOB: <what>, HH:MM, about N min.`, land it in
  small green passes, log it done.
- **In Rex?** (`REX_BLOCK` set): read the `rex` skill (`rex skill show`) to inspect other sessions
  read-only when coordinating on the hot branch (`work-loop` `references/hot-branch.md`).
- **Model tiers:** "low", "mid" and "high" tier mean your own rig's models, always their newest
  release: claude haiku, sonnet, opus; codex luna, terra, sol; agy helium, helium, neon (hydrogen
  is legacy, phased out in favor of helium). Low effort unless the task needs medium. Frontier and
  off-policy models (carbon, argon, Gemini 3.x) only with a written reason. (Test tiers, fast and slow, are a different thing.) A delegate is written tier-effort: "a mid-low
  agent". Detail: the `delegate` skill, `references/rigs.md`.
- **Delegate the ceremony** and stay on the work: commits to a low-low agent ("Use
  the commit-everything skill to get everything committed using atomic conventional commits by
  package"), devnotes to a mid-low agent (`board-upkeep`, a short brief), wide reads and doctor
  passes to mid-low agents (Claude: Explore, read-only) with a narrow brief. <Only for a rig outside
  claude, codex and agy, add to the Model tiers line: "<rig>: low X, mid Y, high Z.">
- **Commit hooks** (`yarn vibes-hooks install` once per clone) format what is staged and run
  check and the fast tests in seconds; read their lines and fix the easy things.
- **Commit scopes:** workspace folder names, `repo` for root config and this file,
  `docs(devnotes)` for `.devnotes/`.
- **Diagnostics: on.** When a skill got in your way, end with a short report in
  `~/projects/vibes-repo/.devnotes/reports/` (`work-loop`, step 8). <Or drop the line: it is
  opt-in.>
- <**Declared here:** the opt-ins this repo takes and the defaults it turns off, one line each
  (work-loop `references/choices.md` lists them): GitHub mode, ADRs, a raised disk floor...>
- **Humans running a session:** the operator's primer,
  https://github.com/heygrady/vibes-repo/blob/main/docs/operating.md<, and
  `docs/operating.md` for what is only true here>.

## Skills

Linked into `.agents/skills/` from `@heygrady/vibes-repo-skills` (`yarn pkg-doctor skills`).

| Skill               | For                                                                     |
| ------------------- | ----------------------------------------------------------------------- |
| `work-loop`         | Every task: ticket and log, hot branch and repo jobs, check, finish     |
| `commit-everything` | The finish: whole tree, atomic conventional commits by package (low-low agent) |
| `board-upkeep`      | Tickets, board, track Now and today's log from a short brief (mid-low agent) |
| `toolchain`         | Vite+, Yarn, uv, ruff, ty, pytest; the command contract; workspaces     |
| `code-organization` | Where code belongs, file size, entry files, imports, moving code        |
| `split-file`        | Breaking a file over the line into named modules, as a repo job         |
| `package-create`    | A new workspace on policy (`yarn pkg-doctor new`)                       |
| `package-doctor`    | A workspace on policy (`yarn pkg-doctor`, fixes, migrations)            |
| `test-doctor`       | Tests on policy; fast tests on every commit, slow and e2e as gates      |
| `cli-feature`       | CLI tools and commands: gunshi (TS), cyclopts (Python), exit codes      |
| `publish`           | Version and release from git history                                   |
| `cross-repo`        | Packages across repos: link while developing, publish, bump, handoffs   |
| `agents-doctor`     | This file and any nested AGENTS.md on policy                            |
| `gh-repo`           | GitHub through gh: the gh doctor, tokens, packages, settings, CI runs   |
| `disk-upkeep`       | Disk floor, warnings as burndowns, a designation for every big asset    |
| `local-upkeep`      | `.local/`: checkouts, leases, budgets, tagging and expiry               |
| `archive-upkeep`    | The archive: official copies, publishing to HF, cleanup (if `.archive`) |

Uncommon tasks have optional skills in the same package that are not linked here. The catalog is
`node_modules/@heygrady/vibes-repo-skills/README.md`. Read the skill's `SKILL.md` there when the
task comes up, or link it with `yarn pkg-doctor skills --add <name>`.

## Toolchain

A hybrid monorepo: TypeScript in Yarn 4 workspaces with Vite+ (`vp`: oxfmt, oxlint, type
checks, vitest), Python in one uv workspace with ruff, ty and pytest. Every folder under
`apps/`, `packages/` and `tools/` is one or the other. The `toolchain` skill has the rest.

- Node <24> (`.node-version`), Yarn 4 (`packageManager`), Python <3.12> (`.python-version`).
- <Only what this repo adds or does differently: a build backend (the Python one lives here), an app framework, a Deno-exception package.>
- Repo decisions (kind, visibility, publishing, environments): `vibes.json` (toolchain skill,
  `references/vibes-config.md`). <Plus, if true: "No package is used by another repo yet.">

## Commands

Run from the repo root.

| Command           | What it does                                                  |
| ----------------- | ------------------------------------------------------------- |
| `yarn && uv sync` | install node and Python deps                                  |
| `yarn fmt`        | fix everything auto-fixable; always safe                      |
| `yarn lint`       | the linters alone; `yarn fmt:check` the format check alone    |
| `yarn check`      | the gate: <vp check, ruff, ty, code-rules, pkg-doctor>        |
| `yarn test`       | the fast tier, both languages; <`yarn test:slow` the slow tier; `yarn test:e2e` the apps' e2e, where the repo has them> |
| `yarn build`      | <what it builds>                                              |
| `yarn dev`        | <what it starts>                                              |

Each has `:ts` and `:py` parts (`yarn test:py`, `yarn check:ts`). While editing, run the test
you are working on: `yarn test:ts packages/x/tests/a.test.ts -t "name"`,
`yarn test:py packages/x/tests/test_a.py::test_b`, or one package (`yarn test:ts packages/x`);
`yarn test` is for the finish. Per-package patterns: the `toolchain` skill.

**The operator owns the dev servers.** The person running the session runs `yarn dev`, or one
app's (`yarn workspace <app> run dev`), in their own terminal. Need it started or restarted? Ask.
Prove behavior with tests (e2e for apps), not the dev server. To debug the dev server itself,
take it over with the operator's say and hand it back after (`toolchain` skill, commands).

<CI, one line: "No CI; pushes are backups." or "CI runs the CI contract (`toolchain` skill,
commands), nothing more." A partial workflow says what it does: "CI only builds the image.">

<The repo's own scripts, one row each, if any: only cross-cutting commands that earn a root
name. A tool's commands are documented in its README or docs/run.md (toolchain skill,
commands, "Scripts and tasks: what earns a name").>

## Packages

Each domain is owned by one package (`code-organization` skill). Add a row with every new
workspace.

| Workspace        | Owns                         | May depend on |
| ---------------- | ---------------------------- | ------------- |
| `packages/<x>`   | <the domain, in its words>   | —             |

## Layout

```text
apps/       runnable apps
packages/   libraries, one domain each
tools/      repo scripts and CLIs
.agents/skills/<name> -> ../../node_modules/@heygrady/vibes-repo-skills/<name> (pkg-doctor skills)
.claude/skills -> ../.agents/skills
.local/     gitignored cache, scratch and data (toolchain skill)
.operator/  the operator's drop folder for agents: gitignored, processed then cleared (toolchain skill)
```

<Storage links (`.archive`), and each nested AGENTS.md with one line on what it covers.>

## Rules

- <Stop-list additions: read-only data, cost limits.>
- <**Shared resources:** what is shared with which repo, and the doc with the protocol.>
- <Domain rules every agent here must know, one or two lines each; detail in package docs.>

## Not Claude?

Codex, agy and other agents: the skills are in `.agents/skills/` and this file is your entry
point. When you first open this repo, add a line to today's log saying whether the skills loaded
for you. Nothing else is needed; there are no per-agent adapters.
````

## A Deno-exception package

There is no Deno-first variant. A package that keeps Deno (it needs WebGPU or another web API Node
lacks) gets one line in the Toolchain section, not its own commands table:

````markdown
- Deno is a per-package exception: `packages/<x>` (WebGPU) keeps its `deno.json`; its `test` script runs `deno test`, through `yarn test`.
````
