import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { checkYarnrc, fixYarnrc } from "../../src/rules/index.ts";
import { repo } from "../fixtures.ts";

const SCOPE = `npmScopes:\n  heygrady:\n    npmRegistryServer: "https://npm.pkg.github.com"\n`;
const pinned = JSON.stringify({ devDependencies: { "@heygrady/code-rules": "^0.4.0" } });

describe("yarn-github-scope", () => {
  it("is silent in a repo that pins no @heygrady package", () => {
    expect(checkYarnrc(repo({ "package.json": "{}" }))).toEqual([]);
    const ws = JSON.stringify({ devDependencies: { "@heygrady/x": "workspace:*" } });
    expect(checkYarnrc(repo({ "package.json": ws }))).toEqual([]);
  });

  it("is an error without the scope block or the preapproval, and fix writes both", () => {
    const root = repo({ "package.json": pinned, ".yarnrc.yml": "nodeLinker: node-modules\n" });
    const [finding] = checkYarnrc(root);
    expect(finding).toMatchObject({ rule: "yarn-github-scope", severity: "error", fixable: true });
    expect(finding?.message).toContain("npmScopes.heygrady");
    expect(finding?.message).toContain("quarantined");
    fixYarnrc(root);
    const yml = readFileSync(join(root, ".yarnrc.yml"), "utf8");
    expect(yml).toContain('npmPreapprovedPackages: ["@heygrady/*"]');
    expect(yml).toContain("heygrady:");
    expect(checkYarnrc(root)).toEqual([]);
  });

  it("adds the glob to an existing preapproval list, flow or block", () => {
    for (const list of ['["a/*"]', '\n  - "a/*"']) {
      const root = repo({
        "package.json": pinned,
        ".yarnrc.yml": `${SCOPE}npmPreapprovedPackages: ${list}\n`,
      });
      expect(checkYarnrc(root)).toHaveLength(1);
      fixYarnrc(root);
      expect(checkYarnrc(root)).toEqual([]);
      expect(readFileSync(join(root, ".yarnrc.yml"), "utf8")).toContain("a/*");
    }
  });

  it("reads past a comment line inside the block list (no false positive, no duplicate)", () => {
    const yml = `${SCOPE}npmPreapprovedPackages:\n  - "a/*"\n  # our own packages\n\n  - "@heygrady/*"\n`;
    const root = repo({ "package.json": pinned, ".yarnrc.yml": yml });
    expect(checkYarnrc(root)).toEqual([]);
    const commented = `${SCOPE}npmPreapprovedPackages:\n  - "a/*"\n  # - "@heygrady/*"\n`;
    expect(checkYarnrc(repo({ "package.json": pinned, ".yarnrc.yml": commented }))).toHaveLength(1);
  });
});
