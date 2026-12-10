import { describe, expect, it } from "vite-plus/test";
import { checkRepo, findWorkspaces } from "../src/index.ts";
import { lines, tempRepo } from "./fixtures.ts";

const deno = (name: string, exports: unknown) => JSON.stringify({ name, exports });

/** A Deno workspace like tecmo's: members with deno.json only, a script folder with none. */
function denoRepo(files: Record<string, string> = {}): string {
  return tempRepo({
    "deno.json": JSON.stringify({ workspace: ["./packages/*", "./tools/*"] }),
    "AGENTS.md": "`packages/ids` `packages/names` `tools/miner` `tools/project-1`",
    "packages/ids/deno.json": deno("@demo/ids", { ".": "./mod.ts", "./join": "./join.ts" }),
    "packages/ids/mod.ts": "export const id = 1;\n",
    "packages/ids/join.ts": "export const join = 1;\n",
    "packages/ids/internal.ts": "export const internal = 1;\n",
    "packages/names/deno.json": deno("@demo/names", "./mod.ts"),
    "packages/names/pyproject.toml": '[project]\nname = "demo-names"\n',
    "packages/names/mod.ts": "export const n = 1;\n",
    "tools/miner/deno.json": deno("@demo/miner", "./mod.ts"),
    "tools/miner/mod.ts": 'import { id } from "@demo/ids";\nexport const m = id;\n',
    "tools/project-1/run.ts": 'import { id } from "../../packages/ids/mod.ts";\n',
    ...files,
  });
}

const found = (root: string) => checkRepo(root).map((v) => `${v.rule} ${v.path} ${v.message}`);

describe("Deno workspaces", () => {
  it("reads a deno.json-only folder as a workspace, and a folder with no manifest as one too", () => {
    const ws = findWorkspaces(denoRepo());
    expect(ws.map((w) => [w.dir, w.language, w.name])).toEqual([
      ["packages/ids", "deno", "@demo/ids"],
      ["packages/names", "python", "demo-names"],
      ["tools/miner", "deno", "@demo/miner"],
      ["tools/project-1", "none", "tools/project-1"],
    ]);
    expect(ws[1]?.specifier).toBe("@demo/names");
  });

  it("takes deno.json exports as the public surface: exported subpaths are not deep imports", () => {
    const root = denoRepo({
      "tools/miner/use.ts": [
        'import { join } from "@demo/ids/join";',
        'import { internal } from "@demo/ids/internal.ts";',
        'import { n } from "@demo/names";',
      ].join("\n"),
    });
    expect(found(root).filter((f) => f.startsWith("import-boundary tools/miner"))).toEqual([
      'import-boundary tools/miner/use.ts "@demo/ids/internal.ts" is a deep import; use "@demo/ids" (its index is the public surface).',
    ]);
  });

  it("takes package.json exports as the public surface when there is no deno.json", () => {
    const root = tempRepo({
      "AGENTS.md": "`packages/ids` `tools/miner`",
      "packages/ids/package.json": JSON.stringify({
        name: "@demo/ids",
        exports: { ".": "./mod.ts", "./join": { import: "./join.ts" } },
      }),
      "packages/ids/mod.ts": "export const id = 1;\n",
      "packages/ids/join.ts": "export const join = 1;\n",
      "packages/ids/internal.ts": "export const internal = 1;\n",
      "tools/miner/package.json": JSON.stringify({
        name: "@demo/miner",
        exports: "./mod.ts",
        dependencies: { "@demo/ids": "workspace:*" },
      }),
      "tools/miner/mod.ts": [
        'import { join } from "@demo/ids/join";',
        'import { internal } from "@demo/ids/internal.ts";',
        "export const m = join + internal;",
      ].join("\n"),
    });
    expect(findWorkspaces(root)[0]?.exports).toEqual({
      ".": "packages/ids/mod.ts",
      "./join": "packages/ids/join.ts",
    });
    expect(found(root).filter((f) => f.startsWith("import-boundary"))).toEqual([
      'import-boundary tools/miner/mod.ts "@demo/ids/internal.ts" is a deep import; use "@demo/ids" (its index is the public surface).',
    ]);
  });

  it("takes a Deno member's imports as its dependencies (it declares none)", () => {
    const root = denoRepo({ "packages/ids/uses_tool.ts": 'import { m } from "@demo/miner";\n' });
    expect(found(root).filter((f) => f.startsWith("dependency-direction"))).toEqual([
      "dependency-direction packages/ids a package may not depend on the tool @demo/miner.",
      expect.stringMatching(/dependency cycle: @demo\/ids -> @demo\/miner -> @demo\/ids/),
    ]);
  });

  it("checks the files of a folder with no manifest: size and relative imports out of it", () => {
    const root = denoRepo({ "tools/project-1/big.ts": lines(501) });
    expect(found(root).filter((f) => f.includes("tools/project-1/"))).toEqual([
      "file-size tools/project-1/big.ts 501 lines, over the 500-line limit. Split it by responsibility, or record why not in code-rules.json.",
      'import-boundary tools/project-1/run.ts "../../packages/ids/mod.ts" reaches outside tools/project-1; import the owning package by name.',
    ]);
  });

  it("treats mod.ts as the entry file of a Deno member", () => {
    const root = denoRepo({
      "packages/ids/sub/mod.ts": 'export { a } from "./a.ts";\n',
      "packages/ids/sub/a.ts": "export const a = 1;\n",
    });
    expect(found(root).filter((f) => f.includes("packages/ids/sub"))).toEqual([
      expect.stringMatching(/^single-module-folder packages\/ids\/sub holds only a and an index/),
    ]);
  });
});
