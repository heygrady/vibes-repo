import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { checkWorkspaces, createWorkspace, namePrefix, planWorkspace } from "../src/index.ts";
import { healthyRepo } from "./fixtures.ts";

describe("createWorkspace", () => {
  it("creates a Python package that matches its siblings and is on policy", () => {
    const root = healthyRepo();
    expect(createWorkspace(root, "py", "tools/gamma", "Gamma things")).toBe("gamma");
    const toml = readFileSync(join(root, "tools/gamma/pyproject.toml"), "utf8");
    expect(toml).toContain('build-backend = "hatchling.build"');
    expect(toml).toContain('packages = ["src/gamma"]');
    expect(toml).toContain('requires-python = ">=3.12,<3.14"');
    expect(checkWorkspaces(root)).toEqual([]);
  });

  it("creates a TS package named like the others", () => {
    const root = healthyRepo({
      "packages/corpus/package.json": JSON.stringify({ name: "@fs/corpus" }),
    });
    expect(createWorkspace(root, "ts", "packages/delta", "Delta")).toBe("@fs/delta");
    expect(existsSync(join(root, "packages/delta/src/index.ts"))).toBe(true);
    expect(checkWorkspaces(root, ["packages/delta"])).toEqual([]);
  });
});

describe("planWorkspace", () => {
  it("lists what createWorkspace would write and writes nothing", () => {
    const root = healthyRepo();
    const before = readFileSync(join(root, "pyproject.toml"), "utf8");
    const plan = planWorkspace(root, "py", "tools/gamma", "Gamma things");
    expect(plan.name).toBe("gamma");
    expect(plan.registersWithUv).toBe(true);
    expect(plan.files.map((f) => f.path)).toContain("tools/gamma/src/gamma/__init__.py");
    expect(existsSync(join(root, "tools/gamma"))).toBe(false);
    expect(readFileSync(join(root, "pyproject.toml"), "utf8")).toBe(before);
  });
});

describe("namePrefix", () => {
  it("takes the most common prefix before the folder name", () => {
    const dirs = [
      { dir: "packages/db", name: "stock-vibes-db", hasPackageJson: false, hasPyproject: true },
      {
        dir: "packages/feeds",
        name: "stock-vibes-feeds",
        hasPackageJson: false,
        hasPyproject: true,
      },
    ];
    expect(namePrefix(dirs, "")).toBe("stock-vibes-");
  });
});
