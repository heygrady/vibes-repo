import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { checkWorkspaces, createWorkspace, namePrefix, planWorkspace } from "../src/index.ts";
import { scanRepo } from "@heygrady/code-rules";
import { healthyRepo } from "./fixtures.ts";

describe("createWorkspace", () => {
  it("creates a Python package that matches its siblings and is on policy", () => {
    const root = healthyRepo();
    expect(createWorkspace(root, "py", "tools/gamma", "Gamma things")).toBe("gamma");
    const toml = readFileSync(join(root, "tools/gamma/pyproject.toml"), "utf8");
    expect(toml).toContain('build-backend = "hatchling.build"');
    expect(toml).toContain('packages = ["src/gamma"]');
    expect(toml).toContain('requires-python = ">=3.13"');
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

  it("writes a README that lists what's here, so agents look before reimplementing", () => {
    const root = healthyRepo();
    createWorkspace(root, "ts-cli", "tools/report", "Reports");
    const text = readFileSync(join(root, "tools/report/README.md"), "utf8");
    expect(text).toContain("## What's here\n\n- `report hello`: print a greeting\n");
    expect(text.indexOf("What's here")).toBeLessThan(text.indexOf("How it works"));
  });
});

describe("createWorkspace for CLI tools", () => {
  it("makes a TS CLI on policy: a bin, gunshi, a route to one command module", () => {
    const root = healthyRepo();
    expect(createWorkspace(root, "ts-cli", "tools/report", "Reports")).toBe("@demo/report");
    const pkg = JSON.parse(readFileSync(join(root, "tools/report/package.json"), "utf8"));
    expect(pkg.bin).toEqual({ report: "./src/cli.ts" });
    expect(pkg.dependencies.gunshi).toBeTruthy();
    const cli = readFileSync(join(root, "tools/report/src/cli.ts"), "utf8");
    expect(cli).toContain('import("./commands/hello.ts")');
    expect(cli).toContain('const NAME = "report";');
    expect(existsSync(join(root, "tools/report/docs/run.md"))).toBe(true);
    const rootPkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
    expect(rootPkg.devDependencies["@demo/report"]).toBe("workspace:*");
    expect(checkWorkspaces(root, ["tools/report"])).toEqual([]);
  });

  it("makes a Python CLI on policy: a script entry, cyclopts, registered with uv", () => {
    const root = healthyRepo();
    expect(createWorkspace(root, "py-cli", "tools/report", "Reports")).toBe("report");
    const toml = readFileSync(join(root, "tools/report/pyproject.toml"), "utf8");
    expect(toml).toContain('[project.scripts]\nreport = "report.cli:main"');
    expect(toml).toMatch(/dependencies = \["cyclopts[^"]*"\]/);
    expect(readFileSync(join(root, "tools/report/src/report/cli.py"), "utf8")).toContain(
      'app.command("report.commands.hello:hello", name="hello"',
    );
    expect(checkWorkspaces(root)).toEqual([]);
  });

  it.each(["ts-cli", "py-cli"] as const)("makes a %s whose entry has a main guard", (kind) => {
    const root = healthyRepo();
    createWorkspace(root, kind, "tools/report", "Reports");
    expect(scanRepo(root).violations.filter((v) => v.rule === "main-guard")).toEqual([]);
  });
});

describe("createWorkspace for a published library", () => {
  const registry = JSON.stringify({
    kind: "library",
    visibility: "private",
    publish: { strategy: "registry" },
    environments: { local: {}, ci: {} },
  });

  it.each(["ts", "ts-cli"] as const)("makes a %s that is public, built and on policy", (kind) => {
    const root = healthyRepo({ "vibes.json": registry });
    createWorkspace(root, kind, "tools/report", "Reports");
    const pkg = JSON.parse(readFileSync(join(root, "tools/report/package.json"), "utf8"));
    expect(pkg.private).toBeUndefined();
    expect(pkg.scripts.build).toBe("vp pack");
    expect(pkg.publishConfig).toMatchObject({
      access: "restricted",
      registry: "https://npm.pkg.github.com",
    });
    expect(existsSync(join(root, "tools/report/vite.config.ts"))).toBe(true);
    expect(checkWorkspaces(root, ["tools/report"])).toEqual([]);
  });

  it("builds a CLI's bin into dist and names the repo when the root does", () => {
    const root = healthyRepo({ "vibes.json": registry });
    const rootPkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
    rootPkg.repository = { type: "git", url: "git+https://github.com/o/demo.git" };
    writeFileSync(join(root, "package.json"), JSON.stringify(rootPkg));
    createWorkspace(root, "ts-cli", "tools/report", "Reports");
    const pkg = JSON.parse(readFileSync(join(root, "tools/report/package.json"), "utf8"));
    // Same shape as `bin`: a string would name the published bin after the package.
    expect(pkg.publishConfig.bin).toEqual({ report: "./dist/cli.js" });
    expect(Object.keys(pkg.bin)).toEqual(["report"]);
    expect(pkg.repository).toEqual({
      type: "git",
      url: "git+https://github.com/o/demo.git",
      directory: "tools/report",
    });
    expect(readFileSync(join(root, "tools/report/vite.config.ts"), "utf8")).toContain("src/cli.ts");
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
      {
        dir: "packages/db",
        name: "example-workbench-db",
        hasPackageJson: false,
        hasPyproject: true,
      },
      {
        dir: "packages/feeds",
        name: "example-workbench-feeds",
        hasPackageJson: false,
        hasPyproject: true,
      },
    ];
    expect(namePrefix(dirs, "")).toBe("example-workbench-");
  });
});
