import { describe, expect, it } from "vite-plus/test";
import { checkWorkspaces } from "../src/index.ts";
import { ALPHA_PYPROJECT, healthyRepo } from "./fixtures.ts";

const rules = (root: string): string[] => checkWorkspaces(root).map((f) => `${f.rule} ${f.path}`);

describe("checkWorkspaces", () => {
  it("passes a repo that is on policy", () => {
    expect(rules(healthyRepo())).toEqual([]);
  });

  it("flags a folder with no manifest, or with both", () => {
    const root = healthyRepo({
      "tools/scripts/run.py": "",
      "tools/both/package.json": "{}",
      "tools/both/pyproject.toml": "",
    });
    expect(rules(root)).toEqual(
      expect.arrayContaining(["manifest tools/scripts", "manifest tools/both"]),
    );
  });

  it("flags an unregistered Python package three ways, all fixable", () => {
    const root = healthyRepo({
      "packages/beta/pyproject.toml": ALPHA_PYPROJECT.replaceAll("alpha", "beta"),
      "packages/beta/src/beta/__init__.py": "",
      "packages/beta/tests/x.py": "",
      "packages/beta/README.md": "",
    });
    const found = checkWorkspaces(root, ["packages/beta"]);
    expect(found.map((f) => f.rule)).toEqual(["uv-member", "uv-root-dependency", "uv-source"]);
    expect(found.every((f) => f.fixable)).toBe(true);
  });

  it("warns about a flat Python layout", () => {
    const root = healthyRepo({
      "tools/flat/pyproject.toml": '[project]\nname = "flat"\n',
      "tools/flat/flat.py": "",
    });
    expect(rules(root)).toContain("python-layout tools/flat");
  });

  it("errors on a member uv would build with setuptools, warns on a virtual one", () => {
    const base = '[project]\nname = "s"\nrequires-python = ">=3.12"\n';
    expect(rules(healthyRepo({ "tools/s/pyproject.toml": base }))).toContain(
      "python-build tools/s",
    );
    const virtual = healthyRepo({
      "tools/s/pyproject.toml": `${base}\n[tool.uv]\npackage = false\n`,
    });
    expect(rules(virtual)).toContain("python-virtual tools/s");
    expect(rules(virtual)).not.toContain("python-build tools/s");
  });

  it("accepts test/ and colocated tests, and lets a published library export its build", () => {
    const lib = JSON.stringify({
      name: "@demo/lib",
      type: "module",
      exports: "./dist/index.js",
      publishConfig: {},
    });
    const root = healthyRepo({
      "packages/lib/package.json": lib,
      "packages/lib/src/index.ts": "",
      "packages/lib/src/a.test.ts": "",
      "packages/lib/README.md": "",
      "tools/t/pyproject.toml": ALPHA_PYPROJECT.replaceAll("alpha", "t"),
      "tools/t/src/t/__init__.py": "",
      "tools/t/test/test_t.py": "",
      "tools/t/README.md": "",
    });
    const found = rules(root).filter((r) => r.startsWith("tests") || r.startsWith("node-exports"));
    expect(found).toEqual([]);
  });

  it("flags internal node dependencies that are not workspace:*", () => {
    const pkg = (name: string, deps: Record<string, string> = {}): string =>
      JSON.stringify({
        name,
        type: "module",
        exports: { ".": "./src/index.ts" },
        dependencies: deps,
      });
    const root = healthyRepo({
      "packages/a/package.json": pkg("@demo/a"),
      "packages/b/package.json": pkg("@demo/b", { "@demo/a": "^1.0.0" }),
    });
    expect(rules(root)).toContain("node-internal-dep packages/b");
  });
});
