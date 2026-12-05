import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { findWorkspaceDirs, readKind } from "@heygrady/repo-doctor";
import {
  BASE_KINDS,
  checkWorkspaces,
  createWorkspace,
  type Evidence,
  fixWorkspaces,
  inferKind,
  type KindRegistry,
  TEMPLATES,
} from "../src/index.ts";
import { healthyRepo } from "./fixtures.ts";

const ts = (extra: Record<string, unknown> = {}) =>
  JSON.stringify({ name: "@demo/x", type: "module", exports: { ".": "./src/index.ts" }, ...extra });
const py = (name: string, more = "") =>
  `[project]\nname = "${name}"\nversion = "0.0.0"\nrequires-python = ">=3.12"\n${more}\n[build-system]\nrequires = ["hatchling"]\nbuild-backend = "hatchling.build"\n`;

/** The `kind` findings, as `<path> <key> <fixable>`. */
function kindFindings(root: string): string[] {
  return checkWorkspaces(root)
    .filter((f) => f.rule === "kind")
    .map((f) => `${f.path} ${f.key} ${f.fixable}`);
}

describe("new records the kind", () => {
  it.each(Object.keys(TEMPLATES))("writes %s into the manifest it lives in", (kind) => {
    const root = healthyRepo();
    createWorkspace(root, kind, "packages/made", "Made");
    expect(readKind(root, "packages/made")).toBe(kind);
    expect(kindFindings(root)).toEqual([]);
  });

  it("puts a Python kind in [tool.vibes], after the build system", () => {
    const root = healthyRepo();
    createWorkspace(root, "py-cli", "tools/report", "Reports");
    const toml = readFileSync(join(root, "tools/report/pyproject.toml"), "utf8");
    expect(toml.endsWith('\n[tool.vibes]\nkind = "py-cli"\n')).toBe(true);
  });
});

describe("inferring the kind", () => {
  const evidence = (over: Partial<Evidence>): Evidence => ({
    dir: "packages/x",
    top: "packages",
    manifest: "package.json",
    bin: false,
    scripts: false,
    module: "x",
    has: () => false,
    ...over,
  });

  it.each([
    [{}, "ts"],
    [{ bin: true }, "ts-cli"],
    [{ top: "apps" }, "ts-app"],
    [{ top: "apps", bin: true }, "ts-cli"],
    [{ manifest: "pyproject.toml" as const }, "py"],
    [{ manifest: "pyproject.toml" as const, scripts: true, top: "tools" }, "py-cli"],
    [{ manifest: "pyproject.toml" as const, top: "apps" }, "py-app"],
    [
      { manifest: "pyproject.toml" as const, has: (p: string) => p.endsWith("registry.py") },
      "py-model-package",
    ],
    [
      {
        manifest: "pyproject.toml" as const,
        scripts: true,
        has: (p: string) => /^src\/x\/(products|datasets)\.py$/.test(p),
      },
      "py-store",
    ],
  ])("%o is %s", (over, kind) => {
    expect(inferKind(evidence(over), BASE_KINDS)).toEqual({ inferred: kind, candidates: [kind] });
  });

  it("leaves no evidence, or two strong kinds at once, to the owner", () => {
    expect(inferKind(evidence({ top: "tools" }), BASE_KINDS)).toEqual({ candidates: [] });
    const both = evidence({
      manifest: "pyproject.toml",
      scripts: true,
      has: (p) => p === "src/x/features/registry.py",
    });
    expect(inferKind(both, BASE_KINDS).candidates).toEqual(["py-cli", "py-model-package"]);
  });

  it("lets a brand's strong kind beat the base fallback it refines", () => {
    const brand: KindRegistry = {
      ...BASE_KINDS,
      "astro-app": { manifest: "package.json", describe: "", evidence: (e) => e.top === "apps" },
    };
    expect(inferKind(evidence({ top: "apps" }), brand).inferred).toBe("astro-app");
  });
});

describe("the kind rule", () => {
  it("warns a missing kind, fixable only when the evidence names one", () => {
    const root = healthyRepo({
      "packages/lib/package.json": ts(),
      "tools/run/package.json": ts({ bin: { run: "./src/cli.ts" } }),
      "tools/loose/package.json": ts(),
      "tools/both/pyproject.toml": py("both", '\n[project.scripts]\nboth = "both.cli:main"\n'),
      "tools/both/src/both/features/registry.py": "",
    });
    expect(kindFindings(root)).toEqual([
      "packages/lib missing true",
      "tools/both missing false",
      "tools/loose missing false",
      "tools/run missing true",
    ]);
  });

  it("warns an unknown kind (a brand may supply it later) and one in the wrong manifest", () => {
    const root = healthyRepo({
      "packages/m/package.json": ts({ vibes: { kind: "astro-app" } }),
      "packages/p/package.json": ts({ vibes: { kind: "py" } }),
    });
    const found = checkWorkspaces(root).filter((f) => f.rule === "kind");
    expect(found.map((f) => [f.path, f.key, f.severity])).toEqual([
      ["packages/m", "unknown", "warning"],
      ["packages/p", "manifest", "warning"],
    ]);
    expect(found[0]?.message).toContain('vibes.json declares no brands ("brands") to supply it');
  });

  it("is quiet for a workspace with both manifests: the manifest error comes first", () => {
    const root = healthyRepo({ "tools/two/package.json": ts(), "tools/two/pyproject.toml": "" });
    expect(kindFindings(root)).toEqual([]);
  });

  it("fix --rule kind records what the evidence names and leaves the rest", () => {
    const root = healthyRepo({
      "packages/lib/package.json": ts(),
      "tools/run/pyproject.toml": py("run", '\n[project.scripts]\nrun = "run.cli:main"\n'),
      "tools/loose/package.json": ts(),
    });
    const fixed = fixWorkspaces(root, [], () => false, ["kind"]);
    expect(fixed.map((f) => f.path)).toEqual(["packages/lib", "tools/run"]);
    expect(findWorkspaceDirs(root).map((w) => [w.dir, w.kind])).toEqual([
      ["packages/alpha", "py"],
      ["packages/lib", "ts"],
      ["tools/loose", undefined],
      ["tools/run", "py-cli"],
    ]);
    expect(kindFindings(root)).toEqual(["tools/loose missing false"]);
  });
});
