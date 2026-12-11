import { describe, expect, it } from "vite-plus/test";
import { checkTestSysPath, isPyTestFile } from "../src/rules/index.ts";
import { collectSources } from "../src/sources.ts";
import { findWorkspaces } from "../src/workspaces.ts";
import { tempRepo } from "./fixtures.ts";

const MANIFEST = '[project]\nname = "demo"\n\n[build-system]\nrequires = []\n';

function found(files: Record<string, string>): string[] {
  const root = tempRepo({ "packages/demo/pyproject.toml": MANIFEST, ...files });
  return checkTestSysPath(collectSources(root, findWorkspaces(root))).map(
    (v) => `${v.rule} ${v.severity} ${v.path}`,
  );
}

describe("test-sys-path", () => {
  it("flags test code that edits sys.path, in each form", () => {
    expect(
      found({
        "packages/demo/tests/test_a.py": "import sys\nsys.path.insert(0, '.')\n",
        "packages/demo/tests/conftest.py": "import sys\n\ndef setup():\n    sys.path.append('x')\n",
        "packages/demo/tests/helpers/build.py": "import sys\nsys.path += ['x']\n",
        "packages/demo/tests/test_b.py": "import sys\nsys.path[:0] = ['x']\n",
      }),
    ).toEqual([
      "test-sys-path error packages/demo/tests/conftest.py",
      "test-sys-path error packages/demo/tests/helpers/build.py",
      "test-sys-path error packages/demo/tests/test_a.py",
      "test-sys-path error packages/demo/tests/test_b.py",
    ]);
  });

  it("leaves a child-process script in a string, a comment, a read and source code alone", () => {
    expect(
      found({
        "packages/demo/tests/test_child.py":
          'SCRIPT = (\n    "import sys\\n"\n    "sys.path.insert(0, d)\\n"\n)\nBODY = """\nsys.path.insert(0, x)\n"""\n',
        "packages/demo/tests/test_comment.py": "# sys.path.insert(0, '.') was the old way\n",
        "packages/demo/tests/test_read.py":
          "import sys\nassert sys.path == sys.path\nfirst = sys.path[0]\n",
        "packages/demo/src/demo/boot.py": "import sys\nsys.path.insert(0, '.')\n",
      }),
    ).toEqual([]);
  });

  it("knows a Python test file", () => {
    expect(isPyTestFile("packages/a/tests/fixtures.py")).toBe(true);
    expect(isPyTestFile("conftest.py")).toBe(true);
    expect(isPyTestFile("tools/x/check_test.py")).toBe(true);
    expect(isPyTestFile("packages/a/src/a/tests.py")).toBe(false);
    expect(isPyTestFile("packages/a/tests/data.json")).toBe(false);
  });
});
