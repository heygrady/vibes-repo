---
name: test-temp-folders
description: Keep tests and tools from leaking temp folders into $TMPDIR - every temp folder a test makes goes through one helper that registers it and removes it when the file ends (even when a test throws), no bare mkdtemp or mkdtempSync in tests, pytest's tmp_path or TemporaryDirectory in Python, tools that clean up in a finally, nothing written into the repo, and the marker-file recipe that proves a test run left nothing behind. Use when writing a test or fixture that needs a scratch folder, a tool that makes a temp file or folder, when a review sees mkdtemp, tempfile.mkdtemp or tmpdir() in a test, when $TMPDIR or /private/var/folders is large, or after adding a fixture to check it cleans up.
---

# Test temp folders

**Tests make no temp folders** (owner, 2026-12-13: "Do not write tests that touch a filesystem,
a database, a network, or a subprocess ... Delete it instead"; test-doctor skill, Zero
infrastructure in tests, and its [reference](../test-doctor/references/infrastructure.md)): pass
data, extract the logic, assert our calls on a mock of a port we own (move 3; never patch the standard library), or delete the test. No `tmp_path`, no `mkdtemp`, no RAM disk. This skill
remains for **tools and source code** that make temp files or folders (clean up in `finally`), for
leftovers from legacy tests being deleted, and for the marker-file check that a run left nothing
behind. The helper rules below apply to a legacy test until its burndown deletes it.

A fixture that makes a folder and never removes it is invisible in one run and enormous in a
month. On 2026-11-11, `$TMPDIR` held 17 GB in 220k entries made in two days, about 100k folders a
day, because the commit hooks run the fast tier on every commit and every run left its folders
behind ([the ticket](../../.devnotes/tickets/closed/261111-standards-test-tmpdir-leaks.md)).

Browsers have their own leak, the Chrome code-sign clone: see [browser-lifecycle](../browser-lifecycle/SKILL.md).

## Rules

- **One helper makes every temp folder.** It registers each folder it makes and removes them all
  when the test file ends. A package has one (`tests/temp.ts`, `tests/conftest.py`); fixtures and
  tests call it, never the platform call.
- **Cleanup survives failures.** Remove in `afterAll` / `afterEach`, a pytest fixture's teardown,
  or a `finally`, never as the last line of a test body: a test that throws skips it.
- **No bare `mkdtemp` or `mkdtempSync` in tests**, and no `tempfile.mkdtemp` in Python tests.
  The helper is the one place that calls it.
- **A legacy test's folder:** until it is deleted, pytest's `tmp_path` (which pytest keeps few and
  prunes) or the helper in vitest. Never write a new one.
- **Tools clean up in `finally`.** Source code that makes a temp file or folder removes it in a
  `finally` (or uses `tempfile.TemporaryDirectory`), on the error path too. Tools run for real,
  not only in tests.
- **Never write into the repo.** A test's scratch goes under the OS temp dir through the helper,
  never into `tests/`, the package or the working tree.
- **A package may not import another's files**, so the helper is a small file per package (the
  code-rules import boundary), not one shared copy. Keep the copies identical.

## TypeScript (vitest)

```ts
// tests/temp.ts
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll } from "vite-plus/test";

const made = new Set<string>();
function sweep(): void {
  for (const dir of made) rmSync(dir, { recursive: true, force: true });
  made.clear();
}
afterAll(sweep); // runs whether the tests passed or threw
process.on("exit", sweep); // a run stopped part way

export function tempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  made.add(dir);
  return dir;
}
```

Import it where a folder is needed (`const root = tempDir("pkg-demo-")`). Registering in the
helper's module body works because vitest evaluates imports inside the test file, so its hooks
belong to that file. Fixtures that return a root (a repo, a bare remote, a stub `gh` folder) call
`tempDir` for every folder, including the second and third.

## Python (pytest)

```python
# a tool (not a test): removed on exit and on error
with tempfile.TemporaryDirectory(prefix="demo-") as scratch:  # removed on exit and on error
    build(Path(scratch))
```

`tempfile.mkdtemp` returns a folder nothing removes: in a tool, pair it with `try/finally` and
`shutil.rmtree(..., ignore_errors=True)`.

## Verify

After touching a fixture or a tool, prove the run leaves nothing:

```sh
touch /tmp/marker && yarn test
find "$TMPDIR" -maxdepth 1 -newer /tmp/marker | sed 's#.*/##' | sort | head
```

The target is none of your prefixes (a few entries from other tools running at the same time,
such as `pytest-of-*`, are not yours). Count with `ls -A "$TMPDIR" | wc -l`. Never delete in
`$TMPDIR` yourself: the owner sweeps it (disk-upkeep).
