import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { checkWorkspaces, fixWorkspaces } from "../src/index.ts";
import { ALPHA_PYPROJECT, healthyRepo } from "./fixtures.ts";

describe("fixWorkspaces", () => {
  it("registers a Python package as member, root dependency and source", () => {
    const root = healthyRepo({
      "packages/beta/pyproject.toml": ALPHA_PYPROJECT.replaceAll("alpha", "beta"),
      "packages/beta/src/beta/__init__.py": "",
      "packages/beta/tests/x.py": "",
      "packages/beta/README.md": "",
      "packages/beta/docs/x.md": "",
    });
    fixWorkspaces(root);
    const toml = readFileSync(join(root, "pyproject.toml"), "utf8");
    expect(toml).toContain('  "packages/beta",');
    expect(toml).toMatch(/dependencies = \[\n {2}"alpha",\n {2}"beta",\n\]/);
    expect(toml).toContain("beta = { workspace = true }");
    expect(toml).toContain('[dependency-groups]\ndev = ["pytest>=8"]');
    expect(checkWorkspaces(root)).toEqual([]);
  });

  it("drops a member whose folder is gone", () => {
    const root = healthyRepo();
    const toml = readFileSync(join(root, "pyproject.toml"), "utf8");
    writeFileSync(
      join(root, "pyproject.toml"),
      toml.replace('"packages/alpha",', '"packages/alpha",\n  "packages/gone",'),
    );
    fixWorkspaces(root);
    expect(readFileSync(join(root, "pyproject.toml"), "utf8")).not.toContain("packages/gone");
  });

  it("moves stray TS tests into tests/, mirroring src/, and rewrites relative imports", () => {
    const root = healthyRepo({
      "packages/lib/package.json": JSON.stringify({
        name: "@demo/lib",
        type: "module",
        exports: "./src/index.ts",
      }),
      "packages/lib/README.md": "",
      "packages/lib/docs/x.md": "",
      "packages/lib/src/index.ts": "",
      "packages/lib/src/foo/bar.ts": "export const x = 1;\n",
      "packages/lib/src/foo/bar.test.ts":
        'import { x } from "./bar.ts";\nvi.mock("../index.ts");\n',
      "packages/lib/src/foo/__tests__/baz.test.ts": 'import { x } from "../bar.ts";\n',
      "packages/lib/test/top.test.ts": 'import { x } from "../src/foo/bar.ts";\n',
    });
    fixWorkspaces(root);
    const read = (p: string) => readFileSync(join(root, "packages/lib", p), "utf8");
    expect(read("tests/foo/bar.test.ts")).toBe(
      'import { x } from "../../src/foo/bar.ts";\nvi.mock("../../src/index.ts");\n',
    );
    expect(read("tests/foo/baz.test.ts")).toBe('import { x } from "../../src/foo/bar.ts";\n');
    expect(read("tests/top.test.ts")).toBe('import { x } from "../src/foo/bar.ts";\n');
    expect(existsSync(join(root, "packages/lib/src/foo/__tests__"))).toBe(false);
    expect(existsSync(join(root, "packages/lib/test"))).toBe(false);
    expect(checkWorkspaces(root).filter((f) => f.path === "packages/lib")).toEqual([]);
  });

  it("moves Python tests out of the module, leaving ones with relative imports", () => {
    const root = healthyRepo({
      "packages/alpha/src/alpha/test_ok.py": "from alpha import x\n",
      "packages/alpha/src/alpha/sub/test_rel.py": "from . import y\n",
    });
    const result = fixWorkspaces(root);
    expect(existsSync(join(root, "packages/alpha/tests/test_ok.py"))).toBe(true);
    expect(existsSync(join(root, "packages/alpha/src/alpha/sub/test_rel.py"))).toBe(true);
    expect(result.filter((f) => !f.fixable).map((f) => f.message)).toEqual([
      "left in place: packages/alpha/src/alpha/sub/test_rel.py: relative imports; import by package name, then move it",
    ]);
  });
});
