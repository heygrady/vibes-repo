import { describe, expect, it } from "vite-plus/test";
import { checkYarnrc } from "../../src/rules/index.ts";
import { repo } from "../fixtures.ts";

const pinned = JSON.stringify({ devDependencies: { "@heygrady/code-rules": "^0.4.0" } });

// What `.yarnrc.yml` lacks, and the fix, are repo-doctor's (tests/links/yarnrc.test.ts).
describe("yarn-github-scope", () => {
  it("is silent in a repo that pins no @heygrady package", () => {
    expect(checkYarnrc(repo({ "package.json": "{}" }))).toEqual([]);
  });

  it("is a fixable error that names what is missing and why", () => {
    const root = repo({ "package.json": pinned, ".yarnrc.yml": "nodeLinker: node-modules\n" });
    const [finding] = checkYarnrc(root);
    expect(finding).toMatchObject({ rule: "yarn-github-scope", severity: "error", fixable: true });
    expect(finding?.message).toContain("npmScopes.heygrady");
    expect(finding?.message).toContain("quarantined");
  });
});
