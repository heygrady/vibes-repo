import { readFileSync, writeFileSync } from "node:fs";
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
});
