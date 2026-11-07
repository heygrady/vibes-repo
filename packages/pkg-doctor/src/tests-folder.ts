import { existsSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const TEST_DIRS = ["tests", "test", "__tests__"];
const TEST_FILE = /(\.test\.[cm]?[jt]sx?|\.spec\.[cm]?[jt]sx?|^test_.*\.py|_test\.py)$/;

function hasTestFile(dir: string, depth: number): boolean {
  if (depth < 0 || !existsSync(dir)) return false;
  return readdirSync(dir).some((name) => {
    if (name === "node_modules" || name.startsWith(".")) return false;
    const path = join(dir, name);
    return statSync(path).isDirectory() ? hasTestFile(path, depth - 1) : TEST_FILE.test(name);
  });
}

/** Tests in `tests/`, `test/` or `__tests__/`, or colocated next to the code in `src/`. */
export function hasTests(root: string, dir: string): boolean {
  return (
    TEST_DIRS.some((name) => existsSync(join(root, dir, name))) ||
    hasTestFile(join(root, dir, "src"), 4)
  );
}
