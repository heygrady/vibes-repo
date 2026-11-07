---
title: CLI framework, the cli-feature skill and CLI package templates
status: closed (completed)
track: standards
created: 2026-11-06
updated: 2026-11-07
---

The vibes-repo CLIs (`code-rules`, `pkg-doctor`, `vibes-hooks`, `vibes-publish`) each hand-roll
their argument parsing in `src/cli.ts`; pkg-doctor treated every flag as taking a value today.
Adopt a framework, write a skill for CLI features and give `pkg-doctor new` CLI templates in both
languages, with filled-in examples in text-geometry.

Owner (2026-11-06): "CLI tools in vibes repo should adopt a CLI framework to make that nicer.
There are many. Pick something modern and light and easy and try not to have it eat the world.
Modular and respecting node module layout (citty is maybe a good one?) is a major plus over
something like yargs that is confusing and focused on chaining and promotes a fat bloated entry
file. We want to be able to configure the routes and keep the features self contained. And we
should create a skill for creating cli features and a template for creating cli tool packages in
typescript and also python. For python, consider a modular framework that can offer a similar
standard interfaces so that flags work as expected without bugs and version and help exist and do
something and generally the tools behave gracefully as proper programs, leaning on the framework
and conventions to make that nice and frictionless to create and to use."

## Done when

- [x] TS framework chosen and recorded (toolchain skill, cli-feature skill).
- [x] Python framework chosen and recorded.
- [x] The four CLIs migrated: a route table, one module per command, behavior unchanged, tests for
      `--help`, `--version`, unknown flags and exit codes; vibes-hooks startup measured.
- [x] `skills/cli-feature` written and linked (AGENTS.md, adopting, toolchain, package-create).
- [x] `pkg-doctor new ts-cli|py-cli`; `tools/example-cli-ts` and `tools/example-cli-py` in
      text-geometry, green.
- [x] football-scans and text-geometry re-installed, hooks run, `yarn check` green.

## Log

- 2026-11-06: filed and started.
- 2026-11-07: closed as completed; every done-when item is done.
  - TS: gunshi, over citty (Owner, 2026-11-06, asked for modular routes): citty accepts unknown flags, missing values and extra arguments silently, exits 1 on usage errors and calls `process.exit`, so no in-process tests. The four CLIs (code-rules, pkg-doctor, vibes-hooks, vibes-publish) have a lazy route table in `src/cli.ts`, one module per command in `src/commands/`, and `main(argv)` returning the exit code. Tests for `--help`, `--version`, unknown flags and exit codes: 84 tests before, 105 after. vibes-hooks startup (Node 24.11): post-commit 91 to 85 ms, usage path 66 to 50 ms.
  - Python: cyclopts over Click, Typer and argparse (lazy `module:func` routes, `--version` built in, typed options, exit 2 on usage errors). Template and text-geometry example only; vibes-repo has no Python CLI.
  - No shared runtime CLI package: the entry is copied from the template so customer tools do not need vibes-repo at runtime.
  - New skill `skills/cli-feature` (SKILL.md, references/typescript.md, references/python.md), linked from AGENTS.md, the docs/adopting.md link loop, toolchain, package-create and test-doctor; linked into football-scans and text-geometry.
  - `pkg-doctor new` gained `ts-cli` and `py-cli` (`src/templates/`, one module per kind); new ts-cli registers the bin as a root `workspace:*` devDependency. text-geometry has `tools/example-cli-ts` and `tools/example-cli-py`, green.
  - code-rules: a folder named `commands/` is exempt from single-module-folder.
  - Docs: `docs/run.md` in each of the four packages, pkg-doctor `docs/create.md`, a field-notes entry.
  - Customer-visible: the shared CLIs now exit 2 on unknown flags, extra arguments and missing folders (`pkg-doctor <typo>` used to say "ok"); messages go to stderr; every CLI has `--help` and `--version`.
  - Open (no new tickets): gunshi quirks, noted in the skill (root help shows the entry's args on every row; `type: number` with no value crashes); yarn adds about 230 ms to every hook run.
