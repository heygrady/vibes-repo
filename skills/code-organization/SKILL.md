---
name: code-organization
description: Domain-driven, package-driven code organization for vibes-style monorepos - which package owns a piece of code, when to start a new package, file size and split signals, entry files, imports across and inside workspaces, and moving code without shims. Use when adding a package or module, moving or renaming code, a file passes 300 lines, deciding where something belongs, or reviewing a diff for structure.
---

# Code organization

This skill owns **domain-driven, package-driven code organization** for vibes-style monorepos.
It teaches how to assign code to workspaces and features, keep files small and named for their
responsibility, expose clean entry files, import across and inside workspaces, and move code without
shims. Production code is everything in `apps/`, `packages/` and `tools/`.

**Why:** Shortcuts come early while everything is small: a re-export left behind after a move, a
`utils.ts`, one more function in an already long file. Each is cheap; together they create
multi-thousand-line files and imports nobody can follow. Agents read large files in pieces and lose
the shape. These are conventions, not clamps: only what is always wrong should fail a build; the
rest is a warning that makes drift visible.

- **References:**
  - Read [references/domains-to-repos.md](references/domains-to-repos.md) when a domain outgrows
    its repo and may need its own.
  - Read [references/hidden-and-shadow-domains.md](references/hidden-and-shadow-domains.md) when
    work uncovers two domains under one name or unowned work.
  - Read [references/enforcement.md](references/enforcement.md) when configuring `code-rules`,
    adding a size exemption or a repo's own "only shrinks" rule, or in a baselined file.
- **Neighbours:** Read [domain-review](../domain-review/SKILL.md) when running a cross-layer
  domain review and systemic burn-down across packages; [split-file](../split-file/SKILL.md) when
  breaking up a file already past 300 lines; [package-create](../package-create/SKILL.md) when
  promoting a feature to a new package; `vibes-package` (`domain-doctor`, from the package skills)
  when auditing a package's features; [cli-feature](../cli-feature/SKILL.md) when laying out CLI
  `commands/`.

## The happy path

1. **Find the owner.** Look the domain up in the repo's ownership map (its `AGENTS.md` or
   `docs/code-organization.md`). Put the code in that package. A separate domain with no package
   yet gets a new package, plus a row in the map; a sub-domain of an existing package is a feature
   there (below).
2. **Name the file for what it does**, in the domain's words: `lexicon.ts`, `ids.py`,
   `filled_export.py`.
3. **Expose it on purpose.** If other workspaces need it, add a named re-export to the package's
   entry file (`src/index.ts`, `__init__.py`) and import it by package name from outside.
4. **Split as it grows**, by responsibility, well before 300 lines. If a file is already past the
   line, use the `split-file` skill.
5. **Move freely** when the shape gets clearer, updating the callers in the same commit.

## Domains and packages

A domain is a part of the problem with its own language. In package-driven development, **each
domain is owned by one package**, and the folder tree inside it is the domain's own breakdown.

- **Packages own domains:** rules, parsing, models, scoring, queries over the domain's tables.
- **Apps compose.** They wire domains together and present them (routes, pages, CLIs that span
  domains). When an app file starts making domain decisions, move the code to the owning package.
- **Tools serve the repo** (checks, scaffolds, job runners). Apps and packages leave them out of
  their imports, so a tool can change without breaking product code.
- **Dependencies point one way:** apps and tools on packages, packages on packages. When two
  workspaces seem to need each other, the part they share is its own domain, and a package of its
  own breaks the cycle.
- **Use the domain's words.** Names come from the problem (`block`, `unit`, `vertical`, `feed
  item`), not technical buckets.
- **A separate domain gets a new package** when its first code lands. It does not grow inside a
  neighbour or an app "for now". A _sub_-domain of a package is a feature, born in that package.
- **A domain that outgrows the repo gets its own** (its own sub-domains, tooling customers take
  apart, a foundational concept): see
  [references/domains-to-repos.md](references/domains-to-repos.md).

### Features and promotion

A package is a domain with a stable promise (its entry file). A **feature** is a sub-domain born
in a package, in `src/<pkg>/features/<feature>/` (`features/<feature>.py` while it is one module);
`vibes-package`'s `domain-doctor` audits this (doctrine: its `docs/domains.md`).

- **Extract:** domain code grows in the package's main module, then moves to `features/<name>`.
  Code still in the main module or in loose modules is the extraction backlog.
- **Folders show the graph.** A feature with sub-features is a folder (`features/bar/baz.py`); a
  feature of one module stays a flat file.
- **Internal by default.** A feature works with same-package code and is not in the entry file.
  An exported feature is a declared promise (see Imports).
- **Promote:** once a second package needs a feature (or a sub-feature), it becomes a package
  (`package-create`), callers move in the same commit, and the graph gains an edge. Not only to
  break a cycle.

### Hidden and shadow domains

Tickets gloss over parts of the work. Part of landing a feature is finding what it left out: two
domains lumped under one name (hidden), or work that happens with no owner (shadow). Name it, own
it, map it, and say so in the ticket: see
[references/hidden-and-shadow-domains.md](references/hidden-and-shadow-domains.md).

### Ownership map

Every repo keeps a table of its workspaces: what each owns and what it may depend on. It lives in
the repo's `AGENTS.md` (small repos) or `docs/code-organization.md`. Add the row with the package.

```markdown
| Workspace        | Owns                                  | May depend on |
| ---------------- | ------------------------------------- | ------------- |
| `packages/feeds` | News feed items and ticker extraction | —             |
```

## Files and folders

**Aim well under 300 lines; past 300 is a warning, past 500 a failure** unless an exemption records
why (one algorithm, a generated table). Tests count too: one test file per module or behavior.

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
adds a hop without adding meaning. A CLI's `commands/` is a folder of route targets, one module per
command, even with one command (`cli-feature` skill); `code-rules` does not flag it.

**Entry files gather; they do not implement.** `src/index.ts` and a package's `__init__.py` are its
public surface: explicit, named re-exports of what other workspaces may use. Keep code out of them
and name each export (rather than `export * from`), so the surface stays a deliberate list. A
top-level `__init__.py` of imports plus `__all__` is exactly right; `code-rules`' `re-exports`
warning fires only when it holds more than that. A function named like its module (`place`) would
shadow it on the surface: give it its own name (`place_in_row`). Everywhere else, import from the
module that owns a thing rather than re-exporting it (`import { x }; export { x }` included): that
keeps the import graph readable.

**A package may also make whole modules public, and says so in its manifest.** In TS that is
`package.json` `exports` (`"./join": "./src/join.ts"`). In Python it is `[tool.vibes] exports` in
`pyproject.toml`: the modules other workspaces may import directly, as Python libraries do
(`from tecmo_player_identity.teams import ...`, like `os.path`):

```toml
[tool.vibes]
exports = ["names", "teams", "roster_tables.*"]   # x.* = the subpackage x and all under it
```

Declare the modules that are the package's API (topical modules callers are meant to use), never
a wildcard over the whole package and never a module named with a leading `_` (Python's private
convention, private whatever the list says). An import into anything not listed is a deep import:
the caller is reaching into the package's internals, which usually means the thing it needs
belongs elsewhere (a hidden domain) or the package holds more than one domain (a mixed one). Fix
that, do not list the module to quiet the finding. `code-rules` checks both sides: undeclared
deep imports, and listed modules that are private or no longer exist.

**Runtime and adapter splits need real differences.** Two adapters with the same behavior share one
module. A file that only renames another module is a re-export.

## Imports

- **From another workspace:** import its package name and nothing deeper
  (`import { VERTICALS } from "@scope/verticals"`, `from block_store import open_store`). The entry
  file is the contract; the folders are its business. The exception is an **exported feature** the
  package declares (TS `exports` subpath, Python names its docs mark public): `foo-model/bar` is
  fine (`code-rules` does not know declared subpaths yet). Declare the dependency in the importer's
  `package.json` or `pyproject.toml`. Need a name the entry file does not offer? Add it there as a
  named re-export: the owning package decides its surface. `from pkg import submodule` gets past the
  check but still ties the caller to the package's internal layout.
- **Inside a workspace:** use relative imports in TS (`./scoring/model.ts`) and absolute own-package
  imports in Python (`from block_store.units import cut`). Import the module that owns the thing,
  not a sibling that happens to pass it along.
- **Keep runtime imports acyclic** inside a package (type-only cycles are fine); a cycle usually
  means a shared piece wants its own module.

## Moving code

Reorganizing as the domain becomes clear is the point.

- Move it, then **update every caller in the same commit.** Skip the shim, the re-export at the old
  path and the "temporary" alias: they outlive everyone's memory of why they exist. Type checks and
  tests find the callers you missed.
- Internal moves only change the entry file's `from` paths.
- Renaming a public name of a **published** package is a breaking change (major version), not an
  alias.
- **Prove a moved module loads with type checks and the import graph** (`tsc --noEmit`, `vp check`,
  `ty`, `deno info`), never by importing or running it: a module without a main guard runs its work
  on import. A CLI entry module needs the guard (`import.meta.main` in TS,
  `if __name__ == "__main__":` in Python; `code-rules` `main-guard`).
- A move that touches many callers is a repo job (`work-loop`, step 1a): schedule it, announce it,
  and land it in small green passes.

## Review checklist

- Is each new file named for one concrete responsibility, in the domain's words?
- Does the code live in the package that owns the domain, or did it land in an app for convenience?
- Would the next feature here mean scrolling past unrelated code? Split now.
- Is a file becoming a dictionary of cases, fixtures or handlers?
- When code moved, were the callers updated rather than bridged?
- Does each entry file expose a deliberate surface, or everything?
- Is domain code sitting in the main module or loose modules that should be a feature? Does a
  feature need promoting?
- Did the work turn up a hidden or shadow domain the ticket did not name? Is it named, owned and
  mapped?

If the repo's `AGENTS.md` says `Diagnostics: on`, end with the diagnostic turn
([work-loop/references/diagnostics.md](../work-loop/references/diagnostics.md)).
