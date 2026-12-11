import { posix } from "node:path";
import type { SourceFile } from "../sources.ts";
import { stripPyComments } from "../syntax.ts";
import type { Violation } from "../violation.ts";

/** A statement that changes the import path: `sys.path.insert(...)`, `.append`, `+=`, `= [...]`. */
const SYS_PATH_EDIT =
  /^[ \t]*sys\.path\s*(?:\.\s*(?:insert|append|extend)\s*\(|\+=|=(?!=)|\[[^\]]*\]\s*=(?!=))/m;

/** A Python test file: `test_*.py`, `*_test.py`, `conftest.py`, or anything under a `tests/` folder. */
export function isPyTestFile(path: string): boolean {
  if (!path.endsWith(".py")) return false;
  const name = posix.basename(path);
  return (
    name === "conftest.py" ||
    /^test_.*\.py$|_test\.py$/.test(name) ||
    path.split("/").slice(0, -1).includes("tests")
  );
}

/**
 * `test-sys-path`, an error: Python test code never edits `sys.path`. Tests run in pytest's
 * importlib mode, where a test folder is not on the import path; putting it back by hand brings
 * back what that mode removes (two same-named helpers in different packages collide, a test
 * depends on which file ran first). Shared helpers are conftest fixtures, or code the package
 * exports (test-doctor skill). A `sys.path` line inside a string, a script a test writes out and
 * runs as a child process, is not an edit and is not flagged.
 */
export function checkTestSysPath(files: readonly SourceFile[]): Violation[] {
  const violations: Violation[] = [];
  for (const file of files) {
    if (!isPyTestFile(file.path)) continue;
    const code = stripPyComments(file.text);
    if (!SYS_PATH_EDIT.test(code)) continue;
    violations.push({
      rule: "test-sys-path",
      severity: "error",
      path: file.path,
      message:
        "test code edits sys.path; tests run in pytest's importlib mode, so share helpers as conftest fixtures or code the package exports (test-doctor skill).",
    });
  }
  return violations;
}
