import { describe, expect, it } from "vite-plus/test";
import { changelogSection, findPackages, parseCommit, prependChangelog } from "../src/index.ts";
import { read, tempRepo } from "./fixtures.ts";

describe("CHANGELOG", () => {
  it("lists a content package's docs commits under Docs", () => {
    const commits = [parseCommit("3333333", "docs(work-loop): x")!];
    expect(changelogSection("0.6.1", "2026-11-09", commits, [])).toBe(
      "## 0.6.1 (2026-11-09)\n\n### Docs\n\n- docs(work-loop): x (3333333)\n",
    );
  });

  it("groups commits by what they did, then hand-written notes", () => {
    const commits = ["feat!: drop v1", "fix: y", "feat: x"].map((m, i) =>
      parseCommit(`${i}`.repeat(7), m)!,
    );
    expect(changelogSection("0.2.0", "2026-11-06", commits, ["Hand note.\nSecond line."])).toBe(
      [
        "## 0.2.0 (2026-11-06)",
        "",
        "### Breaking changes",
        "",
        "- feat!: drop v1 (0000000)",
        "",
        "### Features",
        "",
        "- feat: x (2222222)",
        "",
        "### Fixes",
        "",
        "- fix: y (1111111)",
        "",
        "### Notes",
        "",
        "- Hand note.\n  Second line.",
        "",
      ].join("\n"),
    );
  });

  it("puts the newest section first, under the title", () => {
    const root = tempRepo();
    const web = findPackages(root).find((p) => p.folder === "web")!;
    prependChangelog(root, web, "## 0.1.0 (d)\n");
    prependChangelog(root, web, "## 0.2.0 (d)\n");
    expect(read(root, "packages/web/CHANGELOG.md")).toBe(
      "# @demo/web\n\n## 0.2.0 (d)\n\n## 0.1.0 (d)\n",
    );
  });
});
