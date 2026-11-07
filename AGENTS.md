# vibes-repo

Shared working standards and agent skills for heygrady's repos: how work moves (the work loop),
how code is organized (domains owned by packages), and the portable toolchain. Other repos use it
by linking its skills ([docs/adopting.md](docs/adopting.md)). This repo follows its own rules.

## Start here

1. [docs/principles.md](docs/principles.md): what the standard is for, in the owner's words;
   [docs/field-notes.md](docs/field-notes.md): what has worked and what has not.
2. The `work-loop` skill ([skills/work-loop/SKILL.md](skills/work-loop/SKILL.md)) for every task.
3. `.devnotes/board.md` for open work; tracks in `.devnotes/tracks/`.
4. **Changing a skill?** First read the open diagnostic reports that name it
   (`grep -l <skill> .devnotes/reports/*.md`), fold them in and delete them. Past about ten
   reports, triage the folder first (`.devnotes/README.md`, Reports).

## Layout

```text
skills/<name>/SKILL.md     the skills, each self-contained (references/ for detail)
docs/                      principles and adoption, for people and for refining the skills
.agents/skills/<name>      links to ../../skills/<name>, so agents here use the skills too
.claude/skills             link to ../.agents/skills (Claude Code)
.devnotes/                 tickets, tracks, board, log (skills/work-loop/references/devnotes.md)
```

| Skill               | For                                                                  |
| ------------------- | -------------------------------------------------------------------- |
| `work-loop`         | Ticket to final report; approval and the stop list; hot branch, repo jobs |
| `commit-everything` | The finish: whole tree, atomic conventional commits by package (Haiku) |
| `board-upkeep`      | Tickets, board, track Now and today's log from a short brief (Sonnet)  |
| `split-file`        | Breaking a file over the line into named modules, as a repo job (Sonnet) |
| `package-doctor`    | A workspace on policy: pkg-doctor fixes plus migrations                 |
| `test-tiers`        | Fast tier on every commit, slow tier as a gate; marking slow tests       |
| `test-doctor`       | A package's or file's tests on policy, each with a design goal in `docs/` (Sonnet) |
| `package-create`    | A new workspace, named, built and registered like its siblings         |
| `code-organization` | Domains owned by packages, file size, entry files, imports, moves    |
| `toolchain`         | Vite+, Yarn, uv, ruff, ty, pytest; layout; local storage; bump policy |
| `cli-feature`       | CLI tools and commands: gunshi (TS), cyclopts (Python), help, version, exit codes |
| `publish`           | Version and release: apply changesets, version commits and tags, destinations |
| `agents-doctor`     | A repo's AGENTS.md files on policy: the bootstrap, budget, one home per fact (Sonnet) |
| `repo-create`       | A new repo from the text-geometry template: `pkg-doctor new-repo`, then the judgment steps |

## How we work here

- Work loop; the hot branch is `main`. No remote: this repo does not use GitHub.
- Toolchain: Vite+ and Yarn for `packages/` (the `toolchain` skill; Node 24). `yarn fmt` fixes
  what it can; `yarn lint` is `vp lint` and `yarn fmt:check` is `vp fmt --check`; `yarn check`
  is `vp check` (both of those) plus code-rules and pkg-doctor; `yarn test` is vitest
  (one package: `yarn vp test run packages/<name>`). Markdown is formatted by hand, so
  for a skill change step 3 also means reading it end to end and checking its links resolve.
- Commit scopes: the skill or package folder name (`work-loop`, `code-rules`...), `devnotes`,
  `repo`; `docs/` changes use `docs` as the type with no scope (`docs: ...`).

## Not Claude?

Codex, agy and other agents: the skills are in `.agents/skills/` and this file is your entry
point. When you first open this repo, add a line to today's log saying whether the skills loaded
for you. Nothing else is needed; there are no per-agent adapters.

## Packages

| Workspace             | Owns                                                              | May depend on |
| --------------------- | ----------------------------------------------------------------- | ------------- |
| `packages/code-rules` | The `code-organization` skill's mechanical checks (`code-rules`), and loose mode's baseline and `off` primitives | —             |
| `packages/pkg-doctor` | Workspace policy: manifests, registration, layout; `fix`, `new` and `new-repo` (`pkg-doctor`) | code-rules |
| `packages/git-hooks` | Commit hooks: format staged files, quiet check and test gates, the format commit (`vibes-hooks`) | publish |
| `packages/publish`   | Versions from conventional commits: changesets kept by the post-commit hook, the version and release steps (`vibes-publish`) | —   |

Shared packages reach customers through `yarn link` (the `toolchain` skill).

## Rules

- **Skills are the product.** A rule lives in exactly one skill; others link to it. Customers read
  only the skills (through their links), so a skill may not depend on `docs/`.
- **Keep skills short.** `SKILL.md` under 200 lines; detail in `references/`. The description says
  when to use it, in words an agent will match.
- **Practice what we preach.** Work here runs the work loop, ceremony delegated. What works and
  what does not goes in `docs/field-notes.md`, and a lesson that changes a skill says so.
- **Trust the agent.** Skills lead with the happy path and give the reason beside each caution.
- **Changing a skill changes every customer at once.** Note behavior changes in the log, and in
  the ticket of any customer they affect. A change to the command contract or the workflow also
  means an `agents-doctor` pass on each customer.
- **General here, specific there.** What holds for every repo goes in a skill. What is true of one
  repo (its ownership map, its GPU protocol, its extra stop-list items) stays in that repo's
  `AGENTS.md`.
