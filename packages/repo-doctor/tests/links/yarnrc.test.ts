import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { fixYarnrc, yarnrcMissing } from "../../src/links/yarnrc.ts";
import { repo } from "../fixtures.ts";

const pinned = JSON.stringify({ devDependencies: { "@heygrady/code-rules": "^0.4.0" } });

// The preapproval itself, for every routed scope, is the age-gate rule's (tests/rules/age-gate.test.ts).
describe("yarnrcMissing and fixYarnrc", () => {
  it("asks nothing of a repo that pins no @heygrady package", () => {
    expect(yarnrcMissing(repo({ "package.json": "{}" }))).toEqual([]);
    const ws = JSON.stringify({ devDependencies: { "@heygrady/x": "workspace:*" } });
    expect(yarnrcMissing(repo({ "package.json": ws }))).toEqual([]);
  });

  it("names the scope's route, and fix writes it with the scope's exemption", () => {
    const root = repo({ "package.json": pinned, ".yarnrc.yml": "nodeLinker: node-modules\n" });
    expect(yarnrcMissing(root)).toEqual(["npmScopes.heygrady (GitHub Packages)"]);
    expect(fixYarnrc(root)).toEqual([
      ".yarnrc.yml: npmScopes heygrady (GitHub Packages)",
      ".yarnrc.yml: npmPreapprovedPackages @heygrady/*",
    ]);
    const yml = readFileSync(join(root, ".yarnrc.yml"), "utf8");
    expect(yml).toContain('npmPreapprovedPackages: ["@heygrady/*"]');
    expect(yml).toContain("heygrady:");
    expect(yarnrcMissing(root)).toEqual([]);
    expect(fixYarnrc(root)).toEqual([]);
  });
});
