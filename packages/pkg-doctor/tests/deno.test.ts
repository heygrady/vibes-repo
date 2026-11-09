import { describe, expect, it } from "vite-plus/test";
import { checkWorkspaces, RULES } from "../src/index.ts";
import { healthyRepo } from "./fixtures.ts";

const rules = (root: string): string[] => checkWorkspaces(root).map((f) => `${f.rule} ${f.path}`);

/** A legacy Deno member: deno.json alone, otherwise on policy. */
const DENO_MEMBER = {
  "packages/ids/deno.json": JSON.stringify({ name: "@demo/ids", exports: { ".": "./mod.ts" } }),
  "packages/ids/mod.ts": "export const id = 1;\n",
  "packages/ids/tests/ids.test.ts": "",
  "packages/ids/README.md": "# ids\n",
  "packages/ids/docs/ids.md": "",
};

describe("Deno is a per-package exception", () => {
  it("a deno.json beside a package.json is that package's Deno config: no finding", () => {
    const root = healthyRepo({
      "packages/gpu/package.json": JSON.stringify({
        name: "@demo/gpu",
        type: "module",
        exports: { ".": "./src/index.ts" },
        scripts: { test: "deno test -A" },
        vibes: { kind: "ts" },
      }),
      "packages/gpu/deno.json": JSON.stringify({ name: "@demo/gpu" }),
      "packages/gpu/src/index.ts": "",
      "packages/gpu/tests/gpu.test.ts": "",
      "packages/gpu/README.md": "",
      "packages/gpu/docs/gpu.md": "",
    });
    expect(rules(root)).toEqual([]);
  });

  it("a Deno-only member warns to migrate to package.json, and is not an error", () => {
    const findings = checkWorkspaces(healthyRepo(DENO_MEMBER));
    expect(findings.map((f) => [f.rule, f.severity, f.fixable, f.path])).toEqual([
      ["deno-only", "warning", false, "packages/ids"],
    ]);
    expect(findings[0]?.message).toContain("migrate to package.json");
  });

  it("needs no root deno.json workspace, with or without one", () => {
    const legacy = healthyRepo({
      "deno.json": JSON.stringify({ workspace: ["./packages/*"] }),
      ...DENO_MEMBER,
      "tools/miner/deno.json": JSON.stringify({ name: "@demo/miner" }),
      "tools/miner/tests/x.test.ts": "",
      "tools/miner/README.md": "",
      "tools/miner/docs/x.md": "",
    });
    expect(rules(legacy)).toEqual(["deno-only packages/ids", "deno-only tools/miner"]);
  });

  it("still gets the workspace checks: *_test.ts beside the code warns (not fixable)", () => {
    const root = healthyRepo({ ...DENO_MEMBER, "packages/ids/mod_test.ts": "" });
    expect(rules(root)).toEqual(["deno-only packages/ids", "tests-layout packages/ids"]);
  });

  it("a Deno member that gains a package.json still reports its *_test.ts beside the code", () => {
    const root = healthyRepo({
      ...DENO_MEMBER,
      "packages/ids/package.json": JSON.stringify({
        name: "@demo/ids",
        type: "module",
        exports: { ".": "./src/index.ts" },
        vibes: { kind: "ts" },
      }),
      "packages/ids/src/index.ts": "",
      "packages/ids/src/id_test.ts": "",
      "packages/ids/lib/more_test.ts": "",
      "packages/ids/tests/nested_test.ts": "",
    });
    const findings = checkWorkspaces(root);
    expect(findings.map((f) => [f.rule, f.severity, f.fixable])).toEqual([
      ["tests-layout", "warning", false],
    ]);
    expect(findings[0]?.message).toBe(
      "2 test file(s) outside tests/ (e.g. lib/more_test.ts); 2 Deno-named (*_test.ts), which fix leaves.",
    );
  });

  it("with a pyproject.toml beside the deno.json are two languages in one folder", () => {
    const root = healthyRepo({
      ...DENO_MEMBER,
      "packages/ids/pyproject.toml": '[project]\nname = "ids"\n',
    });
    expect(rules(root)).toContain("manifest packages/ids");
  });

  it("loose mode can turn deno-only off; the old root-workspace rules are gone", () => {
    expect(RULES).toContain("deno-only");
    expect(RULES).not.toContain("deno-workspace");
    expect(RULES).not.toContain("deno-exports");
  });
});
