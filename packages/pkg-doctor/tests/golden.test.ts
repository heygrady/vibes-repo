import { describe, expect, it } from "vite-plus/test";
import { formatFindings } from "@heygrady/repo-doctor";
import { checkWorkspaces } from "../src/index.ts";
import { ALPHA_PYPROJECT, healthyRepo, ROOT_PACKAGE } from "./fixtures.ts";

/**
 * The umbrella's contract while the repo half moves to repo-doctor: `pkg-doctor check` on one
 * repo that trips most rules, repo and package, gives the same findings, message for message.
 * Sorted, so the order the two layers merge in is not part of it.
 */
function offRepo(): string {
  const pkg = (name: string, extra: Record<string, unknown> = {}) =>
    JSON.stringify({ name, type: "module", exports: { ".": "./src/index.ts" }, ...extra });
  return healthyRepo({
    ".githooks/pre-push": null as unknown as string,
    "vibes.json": JSON.stringify({ kind: "library", visibility: "secret" }),
    "package.json": JSON.stringify({
      ...JSON.parse(ROOT_PACKAGE),
      dependencies: { lodash: "^4" },
      devDependencies: { "vite-plus": "*", "@heygrady/rig-ts": "^0.1.0" },
      resolutions: { "@heygrady/rig-other": "portal:../rig/packages/other" },
    }),
    "pkg-doctor.json": JSON.stringify({ dependencies: { exceptions: [{ package: "x" }] } }),
    "uv.lock": "version = 1\n",
    "yarn.lock": "# lock\n",
    // A manifest each way off, and a folder name used twice.
    "tools/scripts/run.py": "",
    "tools/both/package.json": "{}",
    "tools/both/pyproject.toml": "",
    "tools/a/package.json": pkg("@demo/tools-a"),
    // Unregistered Python, a virtual member, a flat layout.
    "packages/beta/pyproject.toml": ALPHA_PYPROJECT.replaceAll("alpha", "beta"),
    "packages/beta/src/beta/__init__.py": "import requests\n",
    "packages/virt/pyproject.toml": '[project]\nname = "virt"\n\n[tool.uv]\npackage = false\n',
    // TS: an internal dep off workspace:*, no ESM, no entry, stray tests, no README or docs.
    "packages/a/package.json": pkg("@demo/a", { dependencies: { lodash: "^4" } }),
    "packages/a/src/index.ts": 'import x from "left-pad";\nexport default x;\n',
    "packages/b/package.json": JSON.stringify({
      name: "@demo/b",
      dependencies: { "@demo/a": "^1.0.0", "is-odd": "^1" },
    }),
    "packages/b/src/b.test.ts": "",
    "packages/c/deno.json": "{}",
  });
}

const stale = () => ({ status: 1, output: "error: stale" });

describe("pkg-doctor check (golden)", () => {
  it("gives the same findings, rule for rule and message for message", async () => {
    const found = checkWorkspaces(offRepo(), [], { run: stale });
    const lines = found.map((f) => `${JSON.stringify([f.key ?? ""])} ${formatFindings([f])}`);
    expect(new Set(found.map((f) => f.rule)).size).toBeGreaterThan(20);
    await expect(`${lines.sort().join("\n")}\n`).toMatchFileSnapshot("golden/check.txt");
  });
});
