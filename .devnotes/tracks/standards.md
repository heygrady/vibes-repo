# Track: standards

**Purpose:** the code organization and toolchain every customer shares, and the shared tools that
check them. **Status:** active.

## Scope

The `code-organization` and `toolchain` skills; shared packages and tools (first: code-rules);
how packages are shared across repos (yarn link; the Python answer). Not here: the work loop
([workflow](workflow.md)).

## Now

- code-rules ported to `packages/code-rules`; football-scans runs it via yarn link. Only the
  stock-vibes switch remains
  ([261106-standards-code-rules](../tickets/open/261106-standards-code-rules.md)). Python sharing
  stays parked.
- Skills drafted 2026-11-06 from stock-vibes' `docs/code-organization.md` and `docs/development.md`
  and football-scans' toolchain.

## Proven, not yet integrated

- `packages/code-rules` runs in football-scans; stock-vibes still has its own copy
  ([261106-standards-code-rules](../tickets/open/261106-standards-code-rules.md)).

## Backlog

- [261106-standards-code-rules](../tickets/open/261106-standards-code-rules.md): code-rules as the
  first shared package; gives this repo its toolchain.
- [261106-standards-python-sharing](../tickets/parked/261106-standards-python-sharing.md): how a
  Python package is shared across repos (parked until one is needed).
- Templates and `yarn new` (stock-vibes `templates/`, `tools/scaffold`) as shared scaffolding,
  after code-rules.
