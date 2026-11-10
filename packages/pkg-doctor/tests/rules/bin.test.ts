import { describe, expect, it } from "vite-plus/test";
import { checkBinEntry } from "../../src/rules/bin.ts";
import type { WorkspaceDir } from "@heygrady/repo-doctor";
import { repo } from "../fixtures.ts";

const w: WorkspaceDir = { dir: "packages/tool", hasPackageJson: true, hasPyproject: false };
const GUARD = 'import { main } from "./main.ts";\nif (import.meta.main) await main([]);\n';

const found = (bin: unknown, src: Record<string, string>) =>
  checkBinEntry(
    repo({
      "packages/tool/package.json": JSON.stringify({ name: "tool", bin }),
      ...Object.fromEntries(Object.entries(src).map(([p, t]) => [`packages/tool/src/${p}`, t])),
    }),
    w,
  ).map((f) => `${f.key}: ${f.message.split(":")[0]}`);

describe("checkBinEntry", () => {
  it("is quiet for a thin bin that nothing imports", () => {
    const src = {
      "cli.ts": GUARD,
      "main.ts": "export async function main() {}\n",
      "index.ts": 'export { main } from "./main.ts";\n',
    };
    expect(found("./src/cli.ts", src)).toEqual([]);
    expect(found({ tool: "./src/cli.ts" }, src)).toEqual([]);
  });

  it("flags a bin the index re-exports (repo-doctor 0.11.0's empty dist/cli.js)", () => {
    const src = {
      "cli.ts": "export async function main() {}\nif (import.meta.main) await main();\n",
      "index.ts": 'export { COMMANDS, main } from "./cli.ts";\n',
    };
    expect(found("./src/cli.ts", src)).toEqual([
      "src/cli.ts: the bin src/cli.ts is imported by src/index.ts",
    ]);
  });

  it("flags a bin imported from a subfolder, with or without an extension or dynamically", () => {
    const flagged = (line: string) =>
      found({ tool: "src/cli.ts" }, { "cli.ts": GUARD, "a/b.ts": line }).length;
    expect(flagged('import { main } from "../cli.js";')).toBe(1);
    expect(flagged('const m = await import("../cli");')).toBe(1);
    expect(flagged('import { x } from "../client.ts";')).toBe(0);
  });
});
