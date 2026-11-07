# Rules and config (`src/rules/`, `code-rules.json`)

The [README](../README.md) lists what errors and what warns. The config details:

- **Exemptions** are `{ "max": <lines>, "reason": "<why, usually a ticket>" }` per file, with `max`
  above the file's current size. The file may not grow past `max`; the exemption is removed when
  the split lands.
- **Ownership map:** the workspace table is read from `ownershipDoc` in `code-rules.json`, or else
  the first of `docs/code-organization.md` and `AGENTS.md` that exists. A workspace with no row is
  a warning; with no doc at all, the warning names `AGENTS.md` (where the standard keeps the map).
- **Root:** the directory the CLI runs in, or the first argument.
- **A folder wrapping one module** (an index or `__init__` plus one file) warns: demote it to a
  flat file. A folder named `commands` is exempt: it is a CLI's route target, one module per
  command (cli-feature skill), and a new tool starts with one.
