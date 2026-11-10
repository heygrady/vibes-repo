---
name: package-doctor
description: Bring a workspace (a folder under apps/, packages/ or tools/) on policy and keep it there - one manifest, registered with Yarn or uv, src layout, tests, README, ownership-map row - using the pkg-doctor tool for the mechanical part and migration notes for the rest. Use when asked to "use the package-doctor skill to make sure <package> is on policy and up to date", when pkg-doctor or code-rules flags a workspace, or before splitting or moving code in a package that looks off.
---

# Package doctor

Policy is what lets every tool and agent find a package's code the same way. A package off policy
is usually just old: written before the policy, or in a hurry. Bringing it on is a migration, done
calmly, without changing what the code does.

## The happy path

1. **Ask the tool.** From the repo root: `yarn pkg-doctor <dir>` (or `yarn check:packages`).
   It lists each finding with its rule and whether it is fixable. `yarn check:rules` adds the
   code-organization findings (size, imports, ownership map).
2. **Apply the mechanical fixes.** `yarn pkg-doctor fix <dir>` applies the fixes the
   reported **errors** need, and nothing else: registration in the root `pyproject.toml`
   (member, uv source, root dependency when the root has a `[project]`), `"type": "module"`,
   internal dependencies as `workspace:*`; then it runs `uv lock`. Baselined and `off` findings
   are left alone. A fixable warning (`tests-layout` moves test files: on a hot branch, a repo
   job) takes `--rule <rule>` or `--all`; `--dry-run` lists what it would do first. Then
   `uv sync` or `yarn`. A `kind` warning (no package kind in the manifest): `fix --rule kind`
   records it when the evidence names one (a `bin` is `ts-cli`, `[project.scripts]` `py-cli`,
   `packages/` alone `ts` or `py`, `apps/` an app); when it lists choices, record the right one
   by hand. An unknown kind is a warning too, naming the brands `vibes.json` declares: declare
   the brand that supplies it (`"brands"`, installed like any tool). A `brand` error is a
   declared brand that is not installed or will not load: install or pin it (`yarn`). A
   finding named `<brand>/<rule>` is that brand's rule for the kind; its skill says how to fix
   it, and `off` and the baseline take it like any rule (vibes-repo pkg-doctor `docs/brands.md`).
3. **Work through the rest** with the matching migration in
   [references/migrations.md](references/migrations.md): no manifest, flat Python layout, missing
   build backend, TS entry and exports, tests and README.
   Tests live in `tests/`, mirroring `src/` (toolchain skill, Tests); `pkg-doctor fix --rule
   tests-layout` moves stray ones, and a Python test it leaves (relative imports) needs its imports by package name.
4. **Ownership map.** The package has a row in the repo's map (`AGENTS.md` or
   `docs/code-organization.md`): what it owns, what it may depend on.
   Code layout (features, extraction, promotion, the graph) is the `domain-doctor` skill's audit
   (vibes-package), not this skill's.
5. **Up to date** means it also matches what its siblings do now: the same build backend, the same
   `requires-python`, devDependencies the root provides not duplicated, scripts named like the
   others'. Compare with a sibling that is on policy. Its commands are documented in its README
   or `docs/run.md` (what, why, the direct call) rather than as root tasks; move any root task
   that runs it there and delete the task (toolchain skill, commands, "Scripts and tasks: what
   earns a name").
6. **Green.** `yarn check` and `yarn test`. `pkg-doctor <dir>` shows no errors; any warnings left
   are ones the ticket's next step will clear (a pending layout move, say).

## Moving is a repo job

Steps 2 and 4 are small. Moving files (flat layout to `src/`, renaming the distribution) touches
every caller and every place that runs the code, so schedule it like any repo job (`work-loop`,
step 1a): wait for the owning track to be quiet, and check nothing long-running has the old paths
loaded (a job runner, a watcher, a queued remote job). When the move has to wait, land the
manifest and registration now and leave the move as the ticket's next step. That still puts the
package in front of the tools.

## Good to know

- Prove a migrated module still loads with type checks and the import graph, never by running
  it (`code-organization`, "Moving code").
- `pkg-doctor` reads the repo's own conventions (naming prefix, build backend) from its other
  workspaces; when the package is the odd one out, it is the package that moves.
- Where the package runs matters as much as where it lives: commands in docs and scripts
  (`uv run python tools/x/run.py`), entry points (`[project.scripts]`, `bin`), job specs that
  upload files by path, CI workflows. Grep for the folder name before and after.
- A finding that is wrong for a package (a deliberate exception) is worth a line in the
  package's README saying why, and a diagnostic report if diagnostics are on.

## Diagnostics

If the repo's `AGENTS.md` says `Diagnostics: on`, end with the diagnostic turn
([work-loop/references/diagnostics.md](../work-loop/references/diagnostics.md)).
