import { describe, expect, it } from "vite-plus/test";
import {
  NESTED_AGENTS_MAX_LINES,
  ROOT_AGENTS_MAX_LINES,
  checkAgentsFiles,
  findAgentsFiles,
} from "../src/rules/index.ts";
import { lines, tempRepo } from "./fixtures.ts";

const manifest = JSON.stringify({ scripts: { check: "vp check", "test:ts": "vp test" } });

/** The findings for a repo with these files, as `<severity> <key>`. */
function found(files: Record<string, string>): string[] {
  const root = tempRepo(
    { "package.json": manifest, "CLAUDE.md": "@AGENTS.md\n", ...files },
    { git: true },
  );
  return checkAgentsFiles(root, findAgentsFiles(root, new Set(Object.keys(files)))).map(
    (v) => `${v.severity} ${v.key} ${v.path}`,
  );
}

describe("agents-md", () => {
  it("is quiet for an AGENTS.md on policy", () => {
    const text =
      "# x\n\nRun `yarn check` and `yarn test:ts packages/a`, `yarn workspace @x/a dev`.\n[docs](docs/a.md)\n";
    expect(found({ "AGENTS.md": text, "docs/a.md": "a\n" })).toEqual([]);
  });

  it("warns past the line budget, tighter for a nested file", () => {
    expect(found({ "AGENTS.md": lines(ROOT_AGENTS_MAX_LINES + 1) })).toEqual([
      "warning size AGENTS.md",
    ]);
    expect(
      found({
        "AGENTS.md": "x\n",
        "packages/a/AGENTS.md": lines(NESTED_AGENTS_MAX_LINES + 1),
        "packages/a/CLAUDE.md": "@AGENTS.md\n",
      }),
    ).toEqual(["warning size packages/a/AGENTS.md"]);
  });

  it("warns when the CLAUDE.md beside it does not import it", () => {
    expect(found({ "AGENTS.md": "x\n", "tools/AGENTS.md": "x\n" })).toEqual([
      "warning claude tools/AGENTS.md",
    ]);
  });

  it("fails a relative link that does not resolve, and leaves URLs and anchors alone", () => {
    const text = "[a](docs/gone.md) [b](https://example.com) [c](#here) [d](docs/a.md#part)\n";
    expect(found({ "AGENTS.md": text, "docs/a.md": "a\n" })).toEqual([
      "error link docs/gone.md AGENTS.md",
    ]);
  });

  it("fails a yarn script or deno task that is not defined, in code only", () => {
    const text =
      "Run `yarn format`, then:\n\n```sh\ndeno task lint\n```\n\nyarn prose is not a command.\n";
    expect(found({ "AGENTS.md": text })).toEqual([
      "error command yarn format AGENTS.md",
      "error command deno task lint AGENTS.md",
    ]);
  });

  it("finds nested files but skips .devnotes", () => {
    const root = tempRepo({ "AGENTS.md": "x\n" });
    const visible = new Set(["AGENTS.md", "tools/AGENTS.md", ".devnotes/kit/AGENTS.md"]);
    expect(findAgentsFiles(root, visible).map((f) => f.path)).toEqual(["AGENTS.md"]);
  });
});
