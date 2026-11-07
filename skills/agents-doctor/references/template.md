# The AGENTS.md template

Copy everything inside the fence, fill the `<placeholders>`, and delete what the repo does not
have (no Python: drop the `:py` rows; no apps: drop `dev`). text-geometry's `AGENTS.md` is this
template filled in. Keep the section names, so every repo reads the same.

````markdown
# <repo>

<What the repo is and what it produces, in two to four lines.> <Backup: "Pushed to GitHub as a
backup (`git push origin main --follow-tags`); no PRs or issues." or "No remote: nothing is
pushed.">

## How work moves

- **Tracks and tickets.** `.devnotes/board.md` is open work at a glance. Each track
  (`.devnotes/tracks/<track>.md`) has a Now saying what is in flight; tickets are in
  `.devnotes/tickets/{open,parked,closed}/`; the day's log is `.devnotes/log/<YYYY-MM-DD>.md`.
  `.devnotes/README.md` says how they work here.
- **Every task runs the `work-loop` skill**, from ticket to final report. The hot branch is
  `main`: `git add` and `git commit` are all you need. Big changes (a split, a move, a rename
  across the repo) are repo jobs: log `- REPO JOB: <what>, HH:MM, about N min.`, land it in
  small green passes, log it done.
- **Delegate the ceremony** and stay on the work: commits to a Haiku agent at low effort ("Use
  the commit-everything skill to get everything committed using atomic conventional commits by
  package"), devnotes to a Sonnet agent (`board-upkeep`, a short brief), wide reads and doctor
  passes to Sonnet or Explore agents with a narrow brief.
- **Commit hooks** (`yarn vibes-hooks install` once per clone) format what is staged and run
  check and the fast tests in seconds; read their lines and fix the easy things.
- **Commit scopes:** workspace folder names, `repo` for root config and this file,
  `docs(devnotes)` for `.devnotes/`.
- **Diagnostics: on.** When a skill got in your way, end with a short report in
  `~/projects/vibes-repo/.devnotes/reports/` (`work-loop`, step 8).

## Skills

Linked from vibes-repo into `.agents/skills/`.

| Skill               | For                                                                     |
| ------------------- | ----------------------------------------------------------------------- |
| `work-loop`         | Every task: ticket and log, hot branch and repo jobs, check, finish     |
| `commit-everything` | The finish: whole tree, atomic conventional commits by package (Haiku)  |
| `board-upkeep`      | Tickets, board, track Now and today's log from a short brief (Sonnet)   |
| `toolchain`         | Vite+, Yarn, uv, ruff, ty, pytest; the command contract; workspaces     |
| `code-organization` | Where code belongs, file size, entry files, imports, moving code        |
| `split-file`        | Breaking a file over the line into named modules, as a repo job         |
| `package-create`    | A new workspace on policy (`yarn pkg-doctor new`)                       |
| `package-doctor`    | A workspace on policy (`yarn pkg-doctor`, fixes, migrations)            |
| `test-tiers`        | Fast tests on every commit, the slow tier as a gate                     |
| `test-doctor`       | Tests on policy, each with a design goal in the package's `docs/`       |
| `cli-feature`       | CLI tools and commands: gunshi (TS), cyclopts (Python), exit codes      |
| `publish`           | Version and release from the changesets                                 |
| `agents-doctor`     | This file and any nested AGENTS.md on policy                            |

## Toolchain

A hybrid monorepo: TypeScript in Yarn 4 workspaces with Vite+ (`vp`: oxfmt, oxlint, type
checks, vitest), Python in one uv workspace with ruff, ty and pytest. Every folder under
`apps/`, `packages/` and `tools/` is one or the other. The `toolchain` skill has the rest.

- Node <24> (`.node-version`), Yarn 4 (`packageManager`), Python <3.12> (`.python-version`).
- <Only what this repo adds or does differently: Deno, a build backend, an app framework.>

## Commands

Run from the repo root.

| Command           | What it does                                                  |
| ----------------- | ------------------------------------------------------------- |
| `yarn && uv sync` | install node and Python deps                                  |
| `yarn fmt`        | fix everything auto-fixable; always safe                      |
| `yarn lint`       | the linters alone; `yarn fmt:check` the format check alone    |
| `yarn check`      | the gate: <vp check, ruff, ty, code-rules, pkg-doctor>        |
| `yarn test`       | the fast tier, both languages; `yarn test:slow` the slow tier |
| `yarn build`      | <what it builds>                                              |
| `yarn dev`        | <what it starts>                                              |

Each has `:ts` and `:py` parts (`yarn test:py`, `yarn check:ts`). While editing, run the test
you are working on: `yarn test:ts packages/x/tests/a.test.ts -t "name"`,
`yarn test:py packages/x/tests/test_a.py::test_b`, or one package (`yarn test:ts packages/x`);
`yarn test` is for the finish. Per-package patterns: the `toolchain` skill.

**The operator owns the dev servers.** The person running the session runs `yarn dev`, or one
app's (`yarn workspace <app> dev`), in their own terminal. Need it started or restarted? Ask.
Prove behavior with tests (e2e for apps), not the dev server. To debug the dev server itself,
take it over with the operator's say and hand it back after (`toolchain` skill, commands).

<Only where the repo runs CI: "CI runs the CI contract (`toolchain` skill, commands), nothing
more.">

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
.agents/skills/<name> -> ~/projects/vibes-repo/skills/<name>
.claude/skills -> ../.agents/skills
.local/     gitignored cache, scratch and data (toolchain skill)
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

## Commands, Deno-first

A repo whose root is `deno.json` replaces the Commands table with its tasks, under the same
names (toolchain skill, `references/commands.md`, "A repo without Yarn"):

````markdown
| Command                | What it does                                              |
| ---------------------- | --------------------------------------------------------- |
| `deno task fmt`        | fix everything auto-fixable; always safe                  |
| `deno task lint`       | the linters alone; `deno task fmt:check` the format check |
| `deno task check`      | the gate: fmt check, lint, types, ruff, ty, code-rules    |
| `deno task test`       | the fast tier, both languages                             |

While editing, run the test you are working on: `deno test -A packages/x/tests/a.test.ts
--filter "name"`, `uv run pytest packages/x/tests/test_a.py::test_b`, or one package
(`deno test -A packages/x`).
````
