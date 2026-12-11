---
name: split-file
description: Break a file that is over the line (300 warns, 500 fails) into modules named for their responsibilities, sized to how far gone it is - a quick pull-out at 550 lines, a planned burndown of several repo jobs at 6,000. Covers the responsibility map, where each piece goes (flat module, feature folder, another package, a new package), moving without behavior change, splitting tests, the common traps, and scheduling the split as a repo job. Use when code-rules flags a file, a ticket says to split one, or the next feature would mean scrolling past unrelated code. Usually handed to a mid-low agent.
---

# Split a file

A big file is several domains sharing an address. The job is to give each one its own name and
place, change nothing about what the code does, and leave the repo green after every step. The
`code-organization` skill has the rules; this is how to apply them to a file that has already
grown past them.

## How far gone is it?

| Size            | What it usually is                                   | How to split it                                                   |
| --------------- | ---------------------------------------------------- | ----------------------------------------------------------------- |
| 300-500 (warns) | One domain plus a passenger or two                   | Pull the passengers out when you next touch the file; no ticket   |
| 500-1,000       | Two to five responsibilities                         | One repo job, one sitting: map, move, test, done                  |
| 1,000-3,000     | Mixed domains; the file is the de facto package      | Map first, in the ticket; then one responsibility per repo job    |
| 3,000+          | A codebase in a file; may hide new packages          | A burndown: a ticket with the map, a series of scheduled repo jobs, draining one domain at a time |

Big files shrink in passes. Each pass moves one responsibility out, updates its callers, and is
green and committed before the next begins. The original file is never a shim: it just gets
smaller, and is gone or demoted to a plain module when the last pass lands.

## The happy path

1. **Read the shape before reading the code.** List the top-level definitions (`grep -n "^def \|^class \|^export "`),
   the section comments, the module-level state, and who imports what from it
   (`grep -rn "<module>" --include=...`). Read the tests that cover it.
2. **Write the responsibility map.** Each group of definitions, the domain name it deserves, and
   its destination. For anything past 1,000 lines, put the map in the ticket. A map row:
   `upload, pull_dir, pull_pages, sync_outputs -> sync.py (moving files to and from the host)`.
3. **Pick each destination** (below): a sibling flat module, a feature folder, an existing package,
   or a new package.
4. **Move, don't rewrite.** Cut the definitions and paste them into the new module whole. Rename
   only what the new home makes redundant (`sync.sync_outputs` may become `sync.outputs`, and
   then update every caller). Leave fixes you notice for a separate commit, or a ticket.
5. **Update every caller in the same pass**, including tests, mocks and patches, entry points and
   anything that loads the file by path. No re-export left at the old address. Add to the entry
   file only what other workspaces really use.
6. **Split the tests to mirror the modules**: one test file per module or behavior, in `tests/`
   at the path that mirrors `src/` (toolchain skill, Tests). A test that
   touches several modules goes with the one whose result it asserts. Shared fixtures go in
   `conftest.py` (Python) or a `fixtures.ts` next to the tests; a constant used by one test stays
   with it. Moving tests is just a move (test runners collect by folder), so only docs name them.
7. **Green, then next.** Format, the linter's autofix (moves leave duplicate and unused imports
   behind: `ruff check --fix`, `vp lint --fix`), check, then test. Count tests before and after:
   the number stays the same. Then hand the pass
   to the commit pass (`commit-everything`) or keep going with the next row.
8. **Close out:** the ticket's map with each row done, any exemption removed from
   `code-rules.json`, the ownership map updated if a package or folder appeared.

## Where each piece goes

- **A feature** (`src/<pkg>/features/foo.py`): the default for a responsibility that is a
  sub-domain of the package. A feature is born in the package it came from and moves out of the
  main module (`code-organization`, features and promotion). The package's entry file stays the
  stable promise.
- **Feature folder** (`features/foo/`): a feature with sub-features, gathered by an `index.ts` /
  `__init__.py` that only re-exports; the tree shows the dependency graph. A one-module feature
  stays a flat file. Apps go deep; they compose many features.
- **Sibling flat module** (`sync.py` next to `cli.py`): a small helper of the same domain that
  is not a sub-domain yet.
- **A contract module** (`person_evidence_contract.ts`, `reference_kinds.ts`): types only, when a
  domain's types are naturally large and shared by its modules and callers (a record shape, a
  schema, a kinds vocabulary). Name it for the domain's contract, never `types.ts`; it holds that
  domain's types and nothing else, and the code that implements them imports it. Python: a
  `contract.py` of dataclasses/TypedDicts. It is the domain's public shape, not a place to park
  annotations.
- **Another existing package**: the code is really that package's domain (it uses that domain's
  words and data). Move it there and import it by package name.
- **A new package** (a promotion), rather than `foo/features/baz/`, when a second package
  needs the feature, or when most of these hold: another workspace wants it
  (now, or on the roadmap); it has dependencies the rest of `foo` does not need; it has its own
  vocabulary and data; it could be tested on its own without `foo`'s internals; another track
  owns it. Stay a feature folder when it is used only by `foo`, leans on `foo`'s internals, or
  would force `foo` to export things that are not its public surface. When in doubt, a feature
  now; promoting a well-shaped feature to a package later is easy.

## Traps

- **The index dumping ground.** Promoting `foo.ts` to `foo/index.ts` with the same contents is not
  a split. The index gathers; the code goes in named modules.
- **Bucket files.** `utils`, `helpers`, `common`, `misc`, `types`, `constants`. A helper shared by
  two groups is its own small domain: name it for what it does (`paths.py`, `retry.ts`).
- **The split-file trap.** Don't move a whole file because one function belongs elsewhere; move
  that function.
- **The barrel trap.** An index that exports everything drags every dependency along. Export what
  callers use.
- **Rewrite creep.** A mixed file invites cleanup. Moving and improving at once makes failures
  impossible to place. Move first; improve in its own commit.
- **Behavior drift.** Outputs, ids, formats and numbers stay identical. If a test changes its
  expected value, stop: that is a bug in the move.
- **Cycles.** Two new modules that import each other share a third responsibility: give it its own
  module.
- **Module state.** Globals other code assigns (`rg.REMOTE = ...`), caches and registries are read
  where they live. Move the readers and the state together, or the assignment silently stops
  reaching them. Grep for `<module>.<NAME> =`.
- **Patch and load paths.** `monkeypatch.setattr("pkg.mod.fn")`, `vi.mock("./mod.ts")`,
  `spec_from_file_location(...)`, `[project.scripts]`, `python -m`, and job specs that upload a
  file by name all name the old place. Grep the repo for the file name, not just its imports.
- **Code that runs somewhere else.** A script shipped to a pod or another host as a single file
  needs its new siblings shipped too (the job's upload list), or should stay one file with a size
  exemption and a reason.
- **Proving it loads.** By type checks and the import graph, never by running the file
  (`code-organization`, "Moving code").
- **Fake progress.** Moving a wrapper while the real logic stays behind does not shrink the domain.
- **Clearing the check is not the goal.** A file over its size or baseline after a type or lint
  pass (explicit export types, wrapped signatures, imports) is still a file doing several things:
  map its domains and split it. Refreshing the baseline to absorb the growth, or moving its
  annotations to a sibling only so the count drops, makes the error go away without improving the
  code. A 1,500-line file is usually three to five domains and five to ten small modules; the
  split also shrinks the import block and the type noise.
- **A real exemption.** One coherent algorithm, a generated table or a fixed protocol can stay long.
  Record why in `code-rules.json` instead of chopping it into arbitrary pieces.

## A split is a repo job

It touches many lines that other agents may be reading or editing, so schedule it like any other
job (GPU, heavy-local, remote):

- **Wait for the owning track to be quiet.** Check its Now and today's log. Live jobs that load the
  file (a long-running process, a queued remote run) are a reason to wait.
- **Announce it** in today's log: `- REPO JOB: split <file> (<package>), HH:MM, about N min.` and
  `- REPO JOB done: <file>, HH:MM.` when finished. Others leave that package alone in between.
- **Stay on the hot branch.** Each pass is small and green, so it lands like any other change. A
  worktree is for the rare split that cannot be made in small green passes.
- **Big burndowns are a series.** One responsibility per job, each job on the ticket's log, spread
  across sessions like any other scheduled work.

## Diagnostics

If the repo's `AGENTS.md` says `Diagnostics: on`, end with the diagnostic turn
([work-loop/references/diagnostics.md](../work-loop/references/diagnostics.md)).
