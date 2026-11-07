import { describe, expect, it } from "vite-plus/test";
import { checkWorkspaces } from "../src/index.ts";
import { healthyRepo } from "./fixtures.ts";

const rules = (root: string): string[] => checkWorkspaces(root).map((f) => `${f.rule} ${f.path}`);

/** A healthy repo plus a root deno.json and one Deno member on policy. */
function denoRepo(extra: Record<string, string> = {}): string {
  return healthyRepo({
    "deno.json": JSON.stringify({ workspace: ["./packages/*"] }),
    "packages/ids/deno.json": JSON.stringify({ name: "@demo/ids", exports: { ".": "./mod.ts" } }),
    "packages/ids/mod.ts": "export const id = 1;\n",
    "packages/ids/tests/ids.test.ts": "",
    "packages/ids/README.md": "# ids\n",
    "packages/ids/docs/ids.md": "",
    ...extra,
  });
}

describe("Deno members (deno.json alone)", () => {
  it("are workspaces: on policy with exports, tests, README and docs", () => {
    expect(rules(denoRepo())).toEqual([]);
  });

  it("must be covered by the root deno.json workspace", () => {
    const root = denoRepo({
      "tools/miner/deno.json": JSON.stringify({ name: "@demo/miner", exports: "./mod.ts" }),
      "tools/miner/tests/x.test.ts": "",
      "tools/miner/README.md": "",
      "tools/miner/docs/x.md": "",
    });
    expect(rules(root)).toEqual(["deno-workspace tools/miner"]);
  });

  it("warn with no exports, and with *_test.ts beside the code (not fixable)", () => {
    const root = denoRepo({
      "packages/ids/deno.json": JSON.stringify({ name: "@demo/ids" }),
      "packages/ids/mod_test.ts": "",
    });
    expect(checkWorkspaces(root).map((f) => [f.rule, f.severity, f.fixable])).toEqual([
      ["deno-exports", "warning", false],
      ["tests-layout", "warning", false],
    ]);
  });

  it("with a pyproject.toml beside the deno.json are two languages in one folder", () => {
    const root = denoRepo({ "packages/ids/pyproject.toml": '[project]\nname = "ids"\n' });
    expect(rules(root)).toContain("manifest packages/ids");
  });
});
