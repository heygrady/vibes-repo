# Tests layout (`src/tests-layout.ts`)

Every test lives in the workspace's `tests/` folder, mirroring `src/`. The `tests-layout` rule
finds test files anywhere else; `pkg-doctor fix --rule tests-layout` (or `--all`) moves them. A
bare `fix` does not: it is a warning, and moving every stray test is a repo job.

## Where a stray test goes

| Found at                                  | Moves to                          |
| ----------------------------------------- | --------------------------------- |
| `src/foo/bar.test.ts`                     | `tests/foo/bar.test.ts`           |
| `src/foo/__tests__/bar.test.ts`           | `tests/foo/bar.test.ts`           |
| `test/bar.test.ts`, `__tests__/bar.test.ts` | `tests/bar.test.ts`             |
| `src/<module>/foo/test_bar.py` (Python)   | `tests/foo/test_bar.py`           |

A test file is `*.test.*` or `*.spec.*` (JS/TS), or `test_*.py`, `*_test.py` or `conftest.py`.
Every file inside a `test/` or `__tests__/` folder moves, fixtures included.

Deno names tests `*_test.ts` beside the code. In a node workspace (a Deno member that gained a
`package.json`, say) they still count in `tests-layout`, anywhere outside a `tests/` folder, and
the finding says how many are Deno-named; `fix` leaves those (moving them is the repo's own
decision, as for a Deno member), so a finding with only Deno-named files is not fixable.

## What the move keeps true

- A moved JS/TS file's relative specifiers (`from`, `import()`, `require`, `vi.mock`,
  `importActual`) point at the same files from the new place, including files that moved with it.
- Nothing is overwritten: when the destination exists, the file stays and the fix says so.
- A Python test with relative imports (`from . import x`) stays: it has to import the package by
  name first. The fix reports it as left in place, with that reason.
- Folders the move empties are removed, up to the workspace root.
