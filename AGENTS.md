# vibes-repo

Shared working standards and agent skills for heygrady's repos: how work moves (the work loop),
how code is organized (domains owned by packages), and the portable toolchain. Other repos use it
by linking its skills ([docs/adopting.md](docs/adopting.md)). This repo follows its own rules.

## Start here

1. [docs/principles.md](docs/principles.md): what the standard is for, in the owner's words;
   [docs/field-notes.md](docs/field-notes.md): what has worked and what has not;
   [docs/operating.md](docs/operating.md): a session from the human's side (customers link it).
   [docs/decisions/](docs/decisions/README.md): the decisions every repo on the standard lives
   under (ADRs; the `record-decision` skill writes them).
2. The `work-loop` skill ([skills/work-loop/SKILL.md](skills/work-loop/SKILL.md)) for every task.
3. `.devnotes/board.md` for open work; tracks in `.devnotes/tracks/`.
4. **Changing a skill?** First read the open diagnostic reports that name it
   (`grep -l <skill> .devnotes/reports/*.md`), fold them in and delete them. Past about ten
   reports, triage the folder first (`.devnotes/README.md`, Reports).

## Layout

```text
skills/<name>/SKILL.md     the skills, each self-contained (references/ for detail); skills/ is
                           one package, @heygrady/vibes-repo-skills (catalog: skills/README.md)
docs/                      principles and adoption, for people and for refining the skills
.agents/skills/<name>      links to ../../skills/<name>, so agents here use the skills too
.claude/skills             link to ../.agents/skills (Claude Code)
.devnotes/                 tickets, tracks, board, log (skills/work-loop/references/devnotes.md)
```

The catalog, core and optional, is [skills/README.md](skills/README.md): one line per skill.

## How we work here

- **Model tiers:** "low", "mid" and "high" tier mean your own rig's models, always their newest
  release; which models those are, and which are retired or off policy, is in the `delegate` skill
  (`references/rigs.md`) and nowhere else. Low effort unless the task needs medium; an off-policy
  model only with a written reason. (Test tiers are a different thing; tests use no infrastructure
  at all: test-doctor, Zero infrastructure in tests.) A delegate is written tier-effort: "a mid-low
  agent".
- **Workers:** helium, terra and sol relays, built for Claude Code (`.claude/agents/`); sandbox settings in `.agents/` (the `agent-workers` skill).
- **In Rex?** (`REX_BLOCK` set): read the `rex` skill (`rex skill show`) to inspect other sessions
  read-only when coordinating on the hot branch (`work-loop` `references/hot-branch.md`).

- Work loop; GitHub mode, shared hot PR branch: `main` only by merged PR from the one feature
  branch checked out in the tree (work-loop `references/github-mode.md`; look for it before
  branching, respect `RELEASE CEREMONY` log lines). CI is `yarn check` and the tests the PR
  reaches (`--changed`, `test:py:changed`); the ceremony's `yarn test` is the full run. Releases:
  `yarn vibes-flow ceremony` lands the PR (`vibes-flow land`); `.github/workflows/release.yml`
  (`vibes-publish ci`, on a CHANGELOG change) tags and publishes what the PR versioned; no version
  PR (ADR 0004).
- Toolchain: Vite+ and Yarn for the TS packages, one uv workspace (ruff, ty, pytest) for the
  Python one (the `toolchain` skill; Node 24, Python 3.15). `yarn fmt` fixes what it can;
  `yarn check` is `check:ts` (`vp check`), `check:py`, code-rules and pkg-doctor; `yarn test` is
  vitest and pytest (one package: `yarn vp test run packages/<name>`,
  `uv run pytest packages/<name>`). `yarn vibes:upgrade` is the consumer bump (`cross-repo`
  skill). Repo decisions: `vibes.json`. Markdown is formatted by hand, so for a skill change
  step 3 also means reading it end to end and checking its links resolve.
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
| `packages/pkg-doctor` | Workspace policy: manifests, registration, layout, `vibes.json`; `check`, `fix` and `baseline` (the umbrella over both layers), `new`, `skills`; aliases for the commands moved to repo-doctor (`pkg-doctor`) | code-rules, repo-doctor, vibes-config |
| `packages/repo-doctor` | The repo layer: what holds for the repo as a whole, below any one package: workspace discovery, manifest TOML, registration; the repo rules (`check`); cross-repo `link`, `pin` (a host release as a set), `unlink`, `links`, `rename`; `gh`; `new-repo`; `storage`; `registry`; skill links (`repo-doctor`) | vibes-config |
| `packages/flow`      | The workflow ceremonies: branch, commit, finish and release steps with the policy in code, state in the log's BRANCH OPEN / RELEASE CEREMONY / HOLD lines (`vibes-flow`) | publish, repo-doctor, vibes-config |
| `packages/git-hooks` | Commit hooks: format staged files, quiet check and test gates, the format commit; `install` also applies the backup scope (`vibes-hooks`) | publish, repo-doctor |
| `packages/publish`   | Versions from conventional commits: changesets kept by the post-commit hook, the version and release steps (`vibes-publish`) | repo-doctor, vibes-config |
| `packages/vibes-config` | The `vibes.json` contract: schema, reader, natural-homes check, environment classes, the explicit no-op helper | — |
| `packages/vibes-config-py` | The Python twin: reading `vibes.json` and the no-op helper for Python commands | — |
| `packages/scheduler` | Portable job launching for a repo with a worker host (`vibes-scheduler`): job-file rules, upload, Slurm submit over ssh, follow and verified pull, asset replicas by version, the private-git environment build, booking lines; project 05 | — |
| `packages/test-impacted` | Picking the Python tests a change reaches: pytest-impacted over any uv workspace, since a ref or the uncommitted work (`test-impacted`; `vibes-test-impacted`, a git source pinned to `test-impacted@<version>`) | — |
| `packages/test-live-data` | The fast tier reads no live data and, under the zero-infrastructure rule (owner 2026-12-13: no test touches a filesystem, database, network or subprocess; delete it), no disk or process: a pytest plugin over declared roots (archive, live store) and guards with burn-down baselines (`vibes-test-live-data`, a git source pinned to `test-live-data@<version>`) | — |
| `packages/test-live-data-vitest` (TS) | The same rule for Vitest: a setup file over the same declared roots (`@heygrady/test-live-data-vitest/setup`, GitHub Packages) | — |
| `packages/test-ram-temp` | RETIRING (no macOS RAM disk, owner 2026-12-13; consumers drop it at their next pin bump): a pytest plugin putting `tmp_path` and `TMPDIR` on Linux `/dev/shm` (`vibes-test-ram-temp`, a git source pinned to `test-ram-temp@<version>`) | — |
| `packages/store` | The data store policy in code (`vibes-store`): the dataset manifest (write once, read, verify); later the store-package interface; project 07 | — |
| `skills`             | The skills as one package, `@heygrady/vibes-repo-skills` (`"vibes": { "kind": "skills" }`); customers pin it and run `pkg-doctor skills` | — |

Shared packages reach customers through `yarn link` as standing links (`docs/adopting.md`);
other repos' packages follow the `cross-repo` skill.

## Rules

- **Storage warning or low disk?** Check the agents' temp files first: they sit outside every repo, so
  no storage check sees them (13 GB on 2026-12-21). `du -sk /private/tmp/claude-$(id -u)/s/* | sort -rn | head`,
  clean your own, ask before touching another session's (`disk-upkeep` skill). Clear your scratchpad's
  checkouts, environments and downloads when a job ends.
- **Skills are the product.** A rule lives in exactly one skill; others link to it. Customers read
  only the skills (through their links), so a skill may not depend on `docs/`.
- **Keep skills short.** `SKILL.md` under 200 lines; detail in `references/`. The description says
  when to use it, in words an agent will match. A trim to fit the budget that drops a rule or its
  reason is a content change: move the detail to `references/` instead, or flag it. Put both this
  and the end-to-end read in a delegate's brief for a skill edit (`docs/field-notes.md`, 2026-11-09).
- **Practice what we preach.** Work here runs the work loop, ceremony delegated. What works and
  what does not goes in `docs/field-notes.md`, and a lesson that changes a skill says so.
- **Trust the agent.** Skills lead with the happy path and give the reason beside each caution.
- **Changing a skill changes every customer at its next pin** (`repo-doctor pin --latest`; a
  repo linking the checkout at once). Note behavior changes in the log, and in
  the ticket of any customer they affect (a pointer, not work in their tree: they fix their own
  repo). A change to the command contract or the workflow also means an `agents-doctor` pass on
  each customer.
- **General here, specific there.** What holds for every repo goes in a skill. What is true of one
  repo (its ownership map, its GPU protocol, its extra stop-list items) stays in that repo's
  `AGENTS.md`.
