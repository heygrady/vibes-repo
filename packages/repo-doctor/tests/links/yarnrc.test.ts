import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { fixYarnrc, yarnrcMissing } from "../../src/links/yarnrc.ts";
import { repo } from "../fixtures.ts";

const SCOPE = `npmScopes:\n  heygrady:\n    npmRegistryServer: "https://npm.pkg.github.com"\n`;
const pinned = JSON.stringify({ devDependencies: { "@heygrady/code-rules": "^0.4.0" } });

describe("yarnrcMissing and fixYarnrc", () => {
  it("asks nothing of a repo that pins no @heygrady package", () => {
    expect(yarnrcMissing(repo({ "package.json": "{}" }))).toEqual([]);
    const ws = JSON.stringify({ devDependencies: { "@heygrady/x": "workspace:*" } });
    expect(yarnrcMissing(repo({ "package.json": ws }))).toEqual([]);
  });

  it("names the scope block and the preapproval, and fix writes both", () => {
    const root = repo({ "package.json": pinned, ".yarnrc.yml": "nodeLinker: node-modules\n" });
    const missing = yarnrcMissing(root);
    expect(missing).toHaveLength(2);
    expect(missing[0]).toContain("npmScopes.heygrady");
    fixYarnrc(root);
    const yml = readFileSync(join(root, ".yarnrc.yml"), "utf8");
    expect(yml).toContain('npmPreapprovedPackages: ["@heygrady/*"]');
    expect(yml).toContain("heygrady:");
    expect(yarnrcMissing(root)).toEqual([]);
  });

  it("adds the glob to an existing preapproval list, flow or block", () => {
    for (const list of ['["a/*"]', '\n  - "a/*"']) {
      const root = repo({
        "package.json": pinned,
        ".yarnrc.yml": `${SCOPE}npmPreapprovedPackages: ${list}\n`,
      });
      expect(yarnrcMissing(root)).toHaveLength(1);
      fixYarnrc(root);
      expect(yarnrcMissing(root)).toEqual([]);
      expect(readFileSync(join(root, ".yarnrc.yml"), "utf8")).toContain("a/*");
    }
  });

  it("reads past a comment line inside the block list (no false positive, no duplicate)", () => {
    const yml = `${SCOPE}npmPreapprovedPackages:\n  - "a/*"\n  # our own packages\n\n  - "@heygrady/*"\n`;
    const root = repo({ "package.json": pinned, ".yarnrc.yml": yml });
    expect(yarnrcMissing(root)).toEqual([]);
    const commented = `${SCOPE}npmPreapprovedPackages:\n  - "a/*"\n  # - "@heygrady/*"\n`;
    expect(yarnrcMissing(repo({ "package.json": pinned, ".yarnrc.yml": commented }))).toHaveLength(
      1,
    );
  });
});
