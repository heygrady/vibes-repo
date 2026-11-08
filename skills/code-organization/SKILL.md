---
name: code-organization
description: Domain-driven, package-driven code organization for vibes-style monorepos - which package owns a piece of code, when to start a new package, file size and split signals, entry files, imports across and inside workspaces, and moving code without shims. Use when adding a package or module, moving or renaming code, a file passes 300 lines, deciding where something belongs, or reviewing a diff for structure.
---

# Code organization

**Organize by domain, keep files small, import from the owner, leave nothing behind when code
moves.** Production code is everything in `apps/`, `packages/` and `tools/`.

Why: the shortcuts come early, while everything is small and nothing seems to matter. A re-export
left behind after a move, a `utils.ts`, one more function in an already long file. Each is cheap;
together they make multi-thousand-line files and imports nobody can follow. Agents read large
files in pieces and lose the shape. These are conventions, not clamps: only what is always wrong
should fail a build; the rest is a warning that makes drift visible.

## The happy path

1. **Find the owner.** Look the domain up in the repo's ownership map (its `AGENTS.md` or
   `docs/code-organization.md`). The code goes in that package. A separate domain with no package
   yet gets a new package, plus a row in the map; a sub-domain of an existing package is a feature
   there (below).
2. **Name the file for what it does**, in the domain's words: `lexicon.ts`, `ids.py`, `filled_export.py`.
3. **Expose it on purpose.** If other workspaces need it, add a named re-export to the package's
   entry file (`src/index.ts`, `__init__.py`) and import it by package name from outside.
4. **Split as it grows**, by responsibility, well before 300 lines. A file already past the line:
   the `split-file` skill.
5. **Move freely** when the shape gets clearer, updating the callers in the same commit.

The rest of this page is the detail behind each step.

## Domains and packages

A domain is a part of the problem with its own language. Package-driven development: **each
domain is owned by one package**, and the folder tree inside it is the domain's own breakdown.

- **Packages own domains**: rules, parsing, models, scoring, queries over the domain's tables.
- **Apps compose.** They wire domains together and present them (routes, pages, CLIs that span
  domains). When an app file starts making domain decisions, move the code to the owning package.
- **Tools serve the repo** (checks, scaffolds, job runners). Apps and packages leave them out of
  their imports, so a tool can change without breaking product code.
- **Dependencies point one way**: apps and tools on packages, packages on packages. When two
  workspaces seem to need each other, the part they share is its own domain, and a package of its
  own breaks the cycle.
- **Use the domain's words.** Names come from the problem (`block`, `unit`, `vertical`, `feed
  item`), not technical buckets.
- **A separate domain gets a new package** when its first code lands. It does not grow inside a
  neighbour or an app "for now". A _sub_-domain of a package is a feature, born in that package.

### Features and promotion

A package is a domain with a stable promise (its entry file). A **feature** is a sub-domain born
in a package, in `src/<pkg>/features/<feature>/` (`features/<feature>.py` while it is one
module); `vibes-package`'s `domain-doctor` audits this.

- **Extract:** domain code grows in the package's main module, then moves to `features/<name>`.
  Code still in the main module or in loose modules is the extraction backlog.
- **Folders show the graph.** A feature with sub-features is a folder
  (`features/bar/baz.py`); a feature of one module stays a flat file.
- **Internal by default.** A feature works with same-package code and is not in the entry file.
  An exported feature is a declared promise (below).
- **Promote:** once a second package needs a feature (or a sub-feature), it becomes a package
  (`package-create`), callers move in the same commit, and the graph gains an edge. Not only to
  break a cycle.
- Doctrine: `~/projects/vibes-package/docs/domains.md`.

### Hidden and shadow domains

A ticket or a plan is written above the work, without the context the work brings, so it names
the obvious parts and glosses over the rest. That is expected, not a flaw in the ticket. Part of
landing any feature is finding what it left out and organizing it:

- **A hidden domain** is two domains lumped under one name (a "dataset" that is both the paid
  labels and the rebuildable build). Test: the parts have different versions, retention, owners
  or failure modes.
- **A shadow domain** is work that already happens with no owner (re-keying when ids move, job
  admission, a review queue). Test: code for it is scattered, repeated, or lives in scratch.

When you find one: name it in the domain's words, write down what it owns and its contract with
its neighbours (inputs, outputs, versions), give it a module or package, add it to the ownership
map, and say so in the ticket. Ask the owner only when the split changes what was asked for. As
the feature grows, keep its internal boundaries explicit, so each part can change without the
others.

### Ownership map

Every repo keeps a table of its workspaces: what each owns and what it may depend on. It lives in
the repo's `AGENTS.md` (small repos) or `docs/code-organization.md`. Add the row with the package.

```markdown
| Workspace        | Owns                                 | May depend on |
| ---------------- | ------------------------------------ | ------------- |
| `packages/feeds` | News feed items and ticker extraction | —             |
```

## Files and folders

**Aim well under 300 lines; past 300 is a warning, past 500 a failure** unless an exemption
records why (one algorithm, a generated table). Tests count too: one test file per module or
behavior.

Split by **responsibility**, not line count: `p2g.ts`, `grid-update.ts`, `g2p.ts` show the domain;
`helpers.ts`, `utils.ts`, `common.ts`, `constants.ts`, `misc.py` hide it. Split signals, to act on
before the size limit forces you:

- several groups of exports that callers use independently;
- a table of cases, constants, fixtures or handlers that has become a dictionary;
- section comments explaining which region of the file you are in;
- tests that naturally describe separate behaviors;
- the next feature would mean scrolling past unrelated code.

Weak signals: several small functions serving one algorithm; a split that would only produce vague
files. A dictionary of sources, presets or fixtures is fine while small; when entries need their
own setup or imports it has become a domain: a folder with one module per entry.

**Flat file, then folder, then flat again.** Start with a flat file named for the concrete thing
(`sentiment/lexicon.ts`). Make it a folder when distinct sub-features appear; folders are
preferred for features that have them, because the tree shows the dependency graph
(`scoring/lexicon.ts`, `scoring/model.ts`, `scoring/index.ts`). Demote back to a flat file, keeping
the concrete name, when a folder shrinks to one module. A folder that wraps one module in an index
adds a hop without adding meaning. A CLI's `commands/` is a folder of route targets, one module
per command, even with one command (`cli-feature` skill); code-rules does not flag it.

**Entry files gather; they do not implement.** `src/index.ts` and a package's `__init__.py` are its
public surface: explicit, named re-exports of what other workspaces may use. Keep code out of
them and name each export (rather than `export * from`), so the surface stays a deliberate list.
A top-level `__init__.py` of imports plus `__all__` is exactly right; code-rules' `re-exports`
warning fires only when it holds more than that.
Everywhere else, import from the module that owns a thing rather than re-exporting it
(`import { x }; export { x }` included): that keeps the import graph readable.

**Runtime and adapter splits need real differences.** Two adapters with the same behavior share one
module. A file that only renames another module is a re-export.

## Imports

- **From another workspace:** its package name and nothing deeper
  (`import { VERTICALS } from "@scope/verticals"`, `from block_store import open_store`). The entry
  file is the contract; the folders are its business. The exception is an **exported feature**
  the package declares (TS `exports` subpath, Python names its docs mark public):
  `foo-model/bar` is fine. code-rules does not know declared subpaths yet. Declare the dependency in the importer's
  `package.json` or `pyproject.toml`. Need a name the entry file does not offer? Add it there, as
  a named re-export: the owning package decides its surface. `from pkg import submodule` gets past
  the check but still ties the caller to the package's internal layout.
- **Inside a workspace:** relative imports in TS (`./scoring/model.ts`), absolute own-package
  imports in Python (`from block_store.units import cut`). Import the module that owns the thing,
  not a sibling that happens to pass it along.
- **Keep runtime imports acyclic** inside a package (type-only cycles are fine); a cycle usually
  means a shared piece wants its own module.

## Moving code

Reorganizing as the domain becomes clear is the point.

- Move it, then **update every caller in the same commit.** Skip the shim, the re-export at the
  old path and the "temporary" alias: they outlive everyone's memory of why they exist. Type
  checks and tests find the callers you missed.
- Internal moves only change the entry file's `from` paths.
- Renaming a public name of a **published** package is a breaking change (major version), not an
  alias.
- **Prove a moved module loads with type checks and the import graph** (`tsc --noEmit`, `vp check`,
  `ty`, `deno info`), never by importing or running it: a module without a main guard runs its
  work on import, and has overwritten real data that way. A CLI entry module needs the guard
  (`import.meta.main` in TS, `if __name__ == "__main__":` in Python).
- A move that touches many callers is a repo job (`work-loop`, step 1a): schedule it, announce
  it, land it in small green passes.

## Scope and enforcement

- Applies to `apps/`, `packages/`, `tools/`, tests included. Research code (`.devnotes/projects/`)
  and scratch are exempt; research code meets the rules when it is promoted into a package.
  Production code reads only from its own inputs, not from scratch or `.devnotes/`, so it works
  in a fresh clone.
- Root config files are not checked; keep them short anyway.
- Where the repo has a rules check (`code-rules`, linked from vibes-repo: file size, import
  boundaries, dependency direction, re-exports, bucket names, ownership map), it runs in
  `yarn check`. Without one, these are review questions. A new warning on a file you touched: fix
  it or say why.
- A long file with a reason gets an exemption in `code-rules.json`, with a `max` above its current
  size: `{ "sizeExemptions": { "tools/x/run.py": { "max": 1000, "reason": "split scheduled: <ticket>" } } }`.
- **Legacy debt only shrinks.** A repo onboarded with a baseline (`code-rules.baseline.json`)
  counts its old findings and fails new ones: a baselined file may shrink but not grow, a new
  file or a new deep import is on policy. Burn it down by touch: when you work in a baselined
  file, leave it smaller (pull out the piece you came for, `split-file`), and when the summary
  says the baseline can tighten, run `code-rules baseline` at the finish and commit it. Never
  re-init to make room; a renamed file is new, so split it rather than move it whole. A rule a
  repo keeps off on purpose has an `off` entry with a reason and a ticket: a boundary, not debt,
  back on when the ticket closes. The same ratchet works for one domain's own rule: a guard test
  whose allowlist only shrinks (a `MAX_ENTRIES` that is never raised).

## Review checklist

- Is each new file named for one concrete responsibility, in the domain's words?
- Does the code live in the package that owns the domain, or did it land in an app for convenience?
- Would the next feature here mean scrolling past unrelated code? Split now.
- Is a file becoming a dictionary of cases, fixtures or handlers?
- When code moved, were the callers updated rather than bridged?
- Does each entry file expose a deliberate surface, or everything?
- Is domain code sitting in the main module or loose modules that should be a feature? Does a feature need promoting?
- Did the work turn up a hidden or shadow domain the ticket did not name? Is it named, owned and mapped?

## Diagnostics

If the repo's `AGENTS.md` says `Diagnostics: on`, end with the diagnostic turn
([work-loop/references/diagnostics.md](../work-loop/references/diagnostics.md)).
