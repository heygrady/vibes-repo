import { describe, expect, it } from "vite-plus/test";
import { matchesPath, runCheck, summaryLine } from "../src/index.ts";
import { lines, tempRepo } from "./fixtures.ts";

/** Two oversized files: one in a Deno member, one in a Python package. */
function repo(off: unknown[], extra: Record<string, string> = {}): string {
  return tempRepo({
    "AGENTS.md": "`packages/deno-lib` `packages/py-lib`",
    "code-rules.json": JSON.stringify({ off }),
    "packages/deno-lib/deno.json": JSON.stringify({ name: "@demo/deno-lib", exports: "./mod.ts" }),
    "packages/deno-lib/mod.ts": 'export { big } from "./big.ts";\n',
    "packages/deno-lib/big.ts": lines(600),
    "packages/py-lib/pyproject.toml": '[project]\nname = "py-lib"\n',
    "packages/py-lib/src/py_lib/big.py": lines(600),
    ...extra,
  });
}

const shown = (root: string) =>
  runCheck(root).shown.map((v) => `${v.severity} ${v.rule} ${v.path}`);
const why = { reason: "kept on purpose", ticket: "2611-x" };

describe("off", () => {
  it("turns a rule off for matching paths, and counts what it hid", () => {
    const root = repo([{ rule: "file-size", paths: ["packages/deno-*"], ...why }]);
    expect(shown(root)).toEqual(["error file-size packages/py-lib/src/py_lib/big.py"]);
    expect(summaryLine(runCheck(root))).toMatch(/; 1 rule\(s\) off \(1 finding\(s\)\)\./);
  });

  it("turns a rule off for a kind of workspace, or repo-wide", () => {
    expect(shown(repo([{ rule: "file-size", kind: "deno", ...why }]))).toEqual([
      "error file-size packages/py-lib/src/py_lib/big.py",
    ]);
    expect(shown(repo([{ rule: "file-size", ...why }]))).toEqual([]);
  });

  it("refuses an entry with no reason or ticket, or an unknown rule: it turns nothing off", () => {
    for (const entry of [
      { rule: "file-size", reason: "no ticket" },
      { rule: "file-size", ticket: "2611-x" },
      { rule: "file-sise", ...why },
    ]) {
      const found = shown(repo([entry]));
      expect(found).toContain("error config code-rules.json");
      expect(found.filter((f) => f.includes("file-size"))).toHaveLength(2);
    }
  });

  it("warns when the entry's ticket has closed, and still applies it", () => {
    const root = repo([{ rule: "file-size", ...why }], {
      ".devnotes/tickets/closed/2611-x.md": "---\ntitle: x\nstatus: closed\n---\n",
    });
    expect(runCheck(root).shown.map((v) => v.message)).toEqual([
      "code-rules.json off[0] (file-size): ticket 2611-x is closed; turn the rule back on.",
    ]);
  });
});

describe("path patterns", () => {
  it("match the path or a folder above it; * stays in a segment, ** crosses them", () => {
    expect(matchesPath("tools/project-47/a/b.ts", "tools/project-*")).toBe(true);
    expect(matchesPath("tools/project-47/a/b.ts", "tools/*.ts")).toBe(false);
    expect(matchesPath("tools/x/a/b_test.ts", "tools/**/*_test.ts")).toBe(true);
    expect(matchesPath("tools/x/b_test.ts", "tools/**/*_test.ts")).toBe(true);
    expect(matchesPath("packages/a.b/c.ts", "packages/a?b")).toBe(true);
    expect(matchesPath("packages/axb/c.ts", "packages/a.b")).toBe(false);
  });
});
