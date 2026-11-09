import { describe, expect, it } from "vite-plus/test";
import { pyOrphans, tsOrphans } from "../../src/deps/orphans.ts";
import { findWorkspaceDirs } from "@heygrady/repo-doctor";
import { ALPHA_PYPROJECT, healthyRepo, repo, ROOT_PACKAGE } from "../fixtures.ts";

const keys = (findings: { key?: string }[]): string[] =>
  findings.map((f) => f.key ?? "").toSorted((a, b) => a.localeCompare(b));

function ts(files: Record<string, string>, pkg: Record<string, unknown>): string[] {
  const root = repo({
    "package.json": ROOT_PACKAGE,
    "packages/lib/package.json": JSON.stringify({ name: "@demo/lib", ...pkg }),
    ...Object.fromEntries(Object.entries(files).map(([p, t]) => [`packages/lib/${p}`, t])),
  });
  const w = findWorkspaceDirs(root).find((d) => d.dir === "packages/lib");
  return keys(w ? tsOrphans(root, w, []) : []);
}

describe("tsOrphans", () => {
  it("wants runtime imports declared; tests may lean on the root's tooling", () => {
    expect(
      ts(
        {
          "src/index.ts":
            'import { cli } from "gunshi";\nimport { readFileSync } from "node:fs";\n',
          "tests/a.test.ts": 'import { it } from "vite-plus/test";\nimport x from "left-pad";\n',
        },
        {},
      ),
    ).toEqual(["undeclared gunshi", "undeclared left-pad"]);
  });

  it("does not read code quoted inside a string as an import", () => {
    expect(ts({ "src/t.ts": "const t = 'import { a } from \"quoted\";';\n" }, {})).toEqual([]);
  });

  it("counts a dependency used when imported, its bin runs, a config names it, or it types an import", () => {
    const found = ts(
      {
        "src/index.ts": 'import fs from "node:fs";\nimport { z } from "zod";\n',
        "tsconfig.json": '{ "extends": "@demo/tsconfig" }',
      },
      {
        scripts: { check: "tsc --noEmit" },
        dependencies: { zod: "*" },
        devDependencies: {
          "@demo/tsconfig": "*",
          "@types/node": "*",
          "@types/zod": "*",
          tsc: "*",
          unused: "*",
        },
      },
    );
    expect(found).toEqual(["unused unused"]);
  });
});

function py(files: Record<string, string>, deps: string, installed = new Map()): string[] {
  const root = healthyRepo({
    "packages/alpha/pyproject.toml": ALPHA_PYPROJECT.replace(
      "dependencies = []",
      `dependencies = ${deps}`,
    ),
    ...Object.fromEntries(Object.entries(files).map(([p, t]) => [`packages/alpha/${p}`, t])),
  });
  const dirs = findWorkspaceDirs(root);
  const w = dirs.find((d) => d.dir === "packages/alpha");
  return keys(w ? pyOrphans(root, w, dirs, [], installed) : []);
}

describe("pyOrphans", () => {
  it("checks imports against [project].dependencies, mapping import names to distributions", () => {
    const installed = new Map([["PIL", new Set(["pillow"])]]);
    expect(
      py(
        {
          "src/alpha/a.py":
            "import json\nfrom PIL import Image\nimport numpy as np, yaml\nfrom alpha import b\nfrom . import c\n",
        },
        '["pillow>=11", "requests"]',
        installed,
      ),
    ).toEqual(["undeclared numpy", "undeclared pyyaml", "unused requests"]);
  });

  it("knows the modules Python 3.14 added to the standard library", () => {
    const src =
      "from compression import zstd\nimport annotationlib\nfrom string.templatelib import Template\n";
    expect(py({ "src/alpha/a.py": src }, "[]")).toEqual([]);
  });

  it("lets tests lean on the root's dev group, and skips their sibling helpers", () => {
    expect(
      py(
        { "tests/test_a.py": "import pytest\nfrom helpers import make\n", "tests/helpers.py": "" },
        "[]",
      ),
    ).toEqual([]);
  });

  it("skips docstrings and scripts quoted for another interpreter", () => {
    expect(py({ "src/alpha/run.py": 'SCRIPT = """\nimport torch\n"""\n' }, "[]")).toEqual([]);
  });
});
