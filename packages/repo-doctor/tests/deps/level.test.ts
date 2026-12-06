import { describe, expect, it } from "vite-plus/test";
import { pyLevel, tsLevel } from "../../src/deps/level.ts";
import { findWorkspaceDirs } from "@heygrady/repo-doctor";
import { ALPHA_PYPROJECT, healthyRepo, ROOT_PYPROJECT } from "../fixtures.ts";

const SOURCE =
  'alpha = { workspace = true }\nrig-core = { path = "../rig/rig-core", editable = true }';

function level(rootToml: string, extra: Record<string, string> = {}): string[] {
  const root = healthyRepo({ "pyproject.toml": rootToml, ...extra });
  return pyLevel(root, findWorkspaceDirs(root), []).map(
    (f) => f.message.split(". Packages")[0] ?? "",
  );
}

describe("dependency-level", () => {
  it("warns a root source or dependency that one member uses, or none", () => {
    const toml = ROOT_PYPROJECT.replace("alpha = { workspace = true }", SOURCE);
    const used = ALPHA_PYPROJECT.replace("dependencies = []", 'dependencies = ["rig-core"]');
    expect(level(toml, { "packages/alpha/pyproject.toml": used })).toEqual([
      "rig-core is a root [tool.uv.sources] entry, but only packages/alpha uses it: move it into packages/alpha/pyproject.toml `[tool.uv.sources]`, then `uv lock`",
    ]);
    expect(level(ROOT_PYPROJECT.replace('["alpha"]', '["alpha", "numpy"]'))).toEqual([
      "numpy is a root dependency, but no workspace declares it",
    ]);
  });

  it("keeps a root source two members share: the one line for both", () => {
    const toml = ROOT_PYPROJECT.replace("alpha = { workspace = true }", SOURCE);
    const used = ALPHA_PYPROJECT.replace("dependencies = []", 'dependencies = ["rig-core"]');
    expect(
      level(toml, {
        "packages/alpha/pyproject.toml": used,
        "packages/beta/pyproject.toml": used.replaceAll("alpha", "beta"),
      }),
    ).toEqual([]);
  });

  it("keeps the source of a root dev-group tool: tooling for the whole workspace", () => {
    const pin =
      'vibes-test-impacted = { git = "https://github.com/heygrady/vibes-repo.git", tag = "test-impacted@0.1.0" }';
    const toml = ROOT_PYPROJECT.replace(
      "alpha = { workspace = true }",
      `alpha = { workspace = true }\n${pin}`,
    ).replace('dev = ["pytest>=8"]', 'dev = ["pytest>=8", "vibes-test-impacted"]');
    expect(level(toml)).toEqual([]);
    // In the root's runtime dependencies instead, it is still a root dependency no member uses.
    expect(
      level(
        toml
          .replace('dev = ["pytest>=8", "vibes-test-impacted"]', 'dev = ["pytest>=8"]')
          .replace('["alpha"]', '["alpha", "vibes-test-impacted"]'),
      ),
    ).toEqual(["vibes-test-impacted is a root dependency, but no workspace declares it"]);
  });

  it("warns a root runtime dependency in package.json that one workspace uses, never the tooling", () => {
    const root = healthyRepo({
      "package.json": JSON.stringify({
        name: "demo",
        workspaces: ["packages/*"],
        dependencies: { zod: "*" },
        devDependencies: { "vite-plus": "*" },
      }),
      "packages/web/package.json": JSON.stringify({ name: "@demo/web" }),
      "packages/web/src/index.ts": 'import { z } from "zod";\n',
    });
    expect(tsLevel(root, findWorkspaceDirs(root), []).map((f) => f.key)).toEqual(["level zod"]);
  });
});
