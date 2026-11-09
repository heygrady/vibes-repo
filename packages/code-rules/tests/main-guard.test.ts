import { describe, expect, it } from "vite-plus/test";
import { checkMainGuard } from "../src/rules/index.ts";
import { findWorkspaces } from "../src/workspaces.ts";
import { tempRepo } from "./fixtures.ts";

/** The findings for a repo with these files, as `<severity> <key> <path>`. */
function found(files: Record<string, string>): string[] {
  const root = tempRepo(files);
  return checkMainGuard(root, findWorkspaces(root)).map(
    (v) => `${v.rule} ${v.severity} ${v.key} ${v.path}`,
  );
}

const GUARDED_TS = "export async function main() {}\nif (import.meta.main) await main();\n";
const pyproject = (scripts: string) =>
  `[project]\nname = "demo-tool"\n\n[project.scripts]\n${scripts}\n\n[build-system]\nrequires = []\n`;

describe("main-guard", () => {
  it("is quiet for a bin and a script entry that guard their work", () => {
    expect(
      found({
        "packages/a/package.json": JSON.stringify({ name: "@d/a", bin: "./src/cli.ts" }),
        "packages/a/src/cli.ts": GUARDED_TS,
        "packages/b/package.json": JSON.stringify({ name: "@d/b", bin: { b: "src/cli.ts" } }),
        "packages/b/src/cli.ts": GUARDED_TS,
        "packages/t/pyproject.toml": pyproject('tool = "demo_tool.cli:main"'),
        "packages/t/src/demo_tool/cli.py":
          'def main():\n    pass\n\n\nif __name__ == "__main__":\n    main()\n',
      }),
    ).toEqual([]);
  });

  it("warns on a bin file with no import.meta.main guard (a comment does not count)", () => {
    expect(
      found({
        "packages/a/package.json": JSON.stringify({ name: "@d/a", bin: { a: "./src/cli.ts" } }),
        "packages/a/src/cli.ts": "// if (import.meta.main)\nawait main(process.argv);\n",
      }),
    ).toEqual(["main-guard warning bin packages/a/src/cli.ts"]);
  });

  it("warns on a [project.scripts] module with no __main__ guard, and skips one it cannot find", () => {
    expect(
      found({
        "packages/t/pyproject.toml": pyproject(
          'tool = "demo_tool.cli:main"\nother = "demo_tool.missing:main"',
        ),
        "packages/t/src/demo_tool/cli.py": "def main():\n    pass\n\n\nmain()\n",
      }),
    ).toEqual(["main-guard warning scripts packages/t/src/demo_tool/cli.py"]);
  });
});
