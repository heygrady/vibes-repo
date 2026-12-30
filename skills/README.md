# Skills catalog

Every skill in this folder, one line each. This folder is one package,
`@heygrady/vibes-repo-skills`, published with the tools. A repo pins it like a tool, and
`yarn pkg-doctor skills` links its skills into `.agents/skills` (pkg-doctor `docs/skills.md`).
The Tier column below is what that command reads.

- **Core** skills are linked into every repo.
- **Optional** skills are uncommon. They are advertised here and in each repo's AGENTS.md, and
  linked only when a repo asks (`pkg-doctor skills --add <name>`). Otherwise read the `SKILL.md`
  directly when the task comes up.

**Package policy is moving to `~/projects/vibes-package`** (owner, 2026-11-08): `package-create`,
`package-doctor`, `code-organization`, `split-file`, `test-doctor`, `cli-feature` and `pkg-doctor`
will be handed over; until each move lands they stay here
([261108-standards-package-policy-handover](../.devnotes/tickets/closed/261108-standards-package-policy-handover.md)).
The entry skills `vibes-package` and `domain-doctor` already live there: a package task is
delegated to a mid-low sub-agent running the vibes-package loop.

**What a repo chooses.** Every rule is a default (turned off by a declaration), an opt-in
(off until declared) or a repo's own (kept in that repo). The one list of the defaults and
opt-ins, with where each is declared, is
[work-loop/references/choices.md](work-loop/references/choices.md).

An optional skill gets an account-level link (`~/.claude/skills/<name>`) only when it is needed
outside a repo. `repo-create` has one because a new repo is started from outside any repo.

| Skill               | Tier     | For                                                                          |
| ------------------- | -------- | ---------------------------------------------------------------------------- |
| `work-loop`         | core     | Every task: ticket and log, hot branch and repo jobs, check, finish          |
| `commit-everything` | core     | The finish: whole tree, atomic conventional commits by package (low-low agent)       |
| `board-upkeep`      | core     | Tickets, board, track Now and today's log from a short brief (mid-low agent)        |
| `code-organization` | core     | Where code belongs, file size, entry files, imports, moving code             |
| `domain-review`     | core     | Cross-layer domain review and systemic burn-down: find mixed/hidden/shadow domains, fan out researchers, burn down in dependency-ordered waves, sweep for downstream echoes |
| `split-file`        | core     | Breaking a file over the line into named modules, as a repo job              |
| `toolchain`         | core     | Vite+, Yarn, uv, ruff, ty, pytest; the command contract; storage             |
| `package-doctor`    | core     | A workspace on policy (`yarn pkg-doctor`, fixes, migrations)                 |
| `package-create`    | core     | A new workspace on policy (`yarn pkg-doctor new`)                            |
| `test-doctor`       | core     | Tests on policy, each with a design goal; zero infrastructure in tests (no file system, database, network or subprocess; extract the logic, delete the rest); fast on every commit, e2e as a gate |
| `test-temp-folders` | core     | Tools that make temp folders: cleanup in finally, the marker-file check; tests make none (zero infrastructure) |
| `browser-lifecycle` | core     | Browsers in tests, tools and agents: which one per use, graceful quit, owned flags, shared Chrome for Testing, clone sweep |
| `publish`           | core     | Version and release from git history                                        |
| `cross-repo`        | core     | Packages across repos: link while developing, publish, bump; tickets and handoffs |
| `gh-repo`           | core     | GitHub through gh: the gh doctor, which token does what, packages, settings, CI runs |
| `cli-feature`       | core     | CLI tools and commands: gunshi (TS), cyclopts (Python), exit codes           |
| `agents-doctor`     | core     | A repo's AGENTS.md files on policy                                           |
| `job-dust-off`      | core     | A job's speed before it runs: read, measure, fix, check the outputs match, watch the full run |
| `disk-upkeep`       | core     | Disk floor, warnings as ticket burndowns, designation and retention for big assets |
| `local-upkeep`     | core     | The local folder ceremony: checkout, lease, budget, tag, expire; `.local/AGENTS.md` |
| `archive-upkeep`   | core     | The archive ceremony: official copies, publish to HF, migrate, clean up; `.archive/AGENTS.md` |
| `vibes-store`       | core     | Managing data: every dataset declared and versioned, a tool per job (Parquet, DuckDB, Arrow, SQLite, Neon), stores, publishing, secrets |
| `google-drive`      | core     | Google Drive as the home of products and job outputs: which login each machine uses and what it can see, jobs that write to Drive, errors |
| `agent-workers`     | optional | Another vendor's agent as your subagent (helium, terra, sol): relay, brief, declared sandbox, setup |
| `delegate`          | core     | Handing work to a subagent and overseeing it without doing it twice: the brief, the red/yellow/green report, the probe, trust per kind of task |
| `doc-rework`        | optional | Writing, reviewing and reworking Markdown documents of every kind: what a good one is, content review, outline, fact check against the source, blind comparison; helium writes, a mid-medium agent of another vendor checks facts |
| `record-decision`   | optional | ADRs in repos that keep them: decided when written, superseded not edited (linked there) |
| `repo-create`       | optional | A new repo from the vibes-repo-example template (account-level link, too)         |
