---
title: CLI framework, the cli-feature skill and CLI package templates
status: open
track: standards
created: 2026-11-06
updated: 2026-11-06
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

- [ ] TS framework chosen and recorded (toolchain skill, cli-feature skill).
- [ ] Python framework chosen and recorded.
- [ ] The four CLIs migrated: a route table, one module per command, behavior unchanged, tests for
      `--help`, `--version`, unknown flags and exit codes; vibes-hooks startup measured.
- [ ] `skills/cli-feature` written and linked (AGENTS.md, adopting, toolchain, package-create).
- [ ] `pkg-doctor new ts-cli|py-cli`; `tools/example-cli-ts` and `tools/example-cli-py` in
      text-geometry, green.
- [ ] football-scans and text-geometry re-installed, hooks run, `yarn check` green.

## Log

- 2026-11-06: filed and started.
