import { writeFileSync } from "node:fs";
import { join } from "node:path";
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
      "packages/beta/docs/x.md": "",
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

  it("warns on an upper cap in requires-python", () => {
    const toml = (spec: string) =>
      healthyRepo({
        "tools/s/pyproject.toml": `[project]\nname = "s"\nrequires-python = "${spec}"\n\n[tool.uv]\npackage = false\n`,
      });
    expect(rules(toml(">=3.12,<3.14"))).toContain("python-requires tools/s");
    expect(rules(toml(">=3.13"))).not.toContain("python-requires tools/s");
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

  it("warns slow or e2e tests that no script runs", () => {
    const app = (scripts: Record<string, string>) => ({
      "apps/site/package.json": JSON.stringify({ name: "@demo/site", type: "module", scripts }),
      "apps/site/tests/a.slow.test.ts": "",
      "apps/site/e2e/home.spec.ts": "",
      "apps/site/README.md": "",
      "apps/site/docs/site.md": "",
    });
    const tiers = (root: string) => rules(root).filter((r) => /^(slow|e2e)-script/.test(r));
    expect(tiers(healthyRepo(app({})))).toEqual(["slow-script apps/site", "e2e-script apps/site"]);
    const declared = app({
      "test:slow": "SLOW_TESTS=1 vp test run --root ../.. apps/site/",
      "test:e2e": "playwright test",
    });
    expect(tiers(healthyRepo(declared))).toEqual([]);
  });

  it("flags tests outside tests/, and lets a published library export its build", () => {
    const lib = JSON.stringify({
      name: "@demo/lib",
      type: "module",
      exports: "./dist/index.js",
      publishConfig: {},
      vibes: { kind: "ts" },
    });
    const root = healthyRepo({
      "packages/lib/package.json": lib,
      "packages/lib/src/index.ts": "",
      "packages/lib/src/a.test.ts": "",
      "packages/lib/README.md": "",
      "packages/lib/docs/x.md": "",
    });
    const found = checkWorkspaces(root).filter((f) => f.path === "packages/lib");
    expect(found.map((f) => [f.rule, f.fixable])).toEqual([["tests-layout", true]]);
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

  it("silence the findings they cover in the check", () => {
    const root = healthyRepo({ "packages/alpha/src/alpha/a.py": "import torch\n" });
    expect(checkWorkspaces(root).map((f) => f.key)).toEqual(["undeclared torch"]);
    writeFileSync(
      join(root, "pkg-doctor.json"),
      JSON.stringify({
        dependencies: {
          exceptions: [
            { package: "torch", rule: "dependency-undeclared", reason: "runs in the GPU image" },
          ],
        },
      }),
    );
    expect(checkWorkspaces(root)).toEqual([]);
  });
});
