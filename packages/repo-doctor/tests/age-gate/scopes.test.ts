import { describe, expect, it } from "vite-plus/test";
import {
  npmRoutedScopes,
  preapprovedGlobs,
  routedScopes,
  withPreapproval,
  yarnVersion,
} from "../../src/age-gate/index.ts";
import { repo } from "../fixtures.ts";

describe("the routed scopes and their exemptions", () => {
  it("routes are npmScopes entries with a registry of their own, and npm's @scope:registry=", () => {
    const yml = `npmScopes:\n  "a":\n    npmRegistryServer: "https://x"\n  b:\n    npmAlwaysAuth: true\n`;
    expect(routedScopes(yml)).toEqual(["a"]);
    expect(
      npmRoutedScopes("@a:registry=https://x\n# @b:registry=https://y\n@c:registry=https://z\n"),
    ).toEqual(["a", "c"]);
  });

  it("reads the preapproval list inline or as a block, past comments, not commented items", () => {
    expect(preapprovedGlobs("npmPreapprovedPackages: [\"a/*\", '@b/*']\n")).toEqual([
      "a/*",
      "@b/*",
    ]);
    const block = `npmPreapprovedPackages:\n  - "a/*"\n  # our own\n\n  - "@b/*"\n  # - "@c/*"\n`;
    expect(preapprovedGlobs(block)).toEqual(["a/*", "@b/*"]);
  });

  it("adds a glob to a flow list, a block list or a new key", () => {
    expect(withPreapproval('npmPreapprovedPackages: ["a/*"]\n', "@b/*")).toBe(
      'npmPreapprovedPackages: ["a/*", "@b/*"]\n',
    );
    expect(
      preapprovedGlobs(withPreapproval('npmPreapprovedPackages:\n  - "a/*"\n', "@b/*")),
    ).toEqual(["@b/*", "a/*"]);
    expect(withPreapproval("x: 1\n", "@b/*")).toBe('x: 1\n\nnpmPreapprovedPackages: ["@b/*"]\n');
  });

  it("reads Yarn's version from yarnPath, else packageManager", () => {
    expect(yarnVersion(repo({}), "yarnPath: .yarn/releases/yarn-4.18.1.cjs\n")).toBe("4.18.1");
    const pm = repo({ "package.json": JSON.stringify({ packageManager: "yarn@4.10.0+sha.x" }) });
    expect(yarnVersion(pm, "")).toBe("4.10.0");
    expect(yarnVersion(repo({}), "")).toBeUndefined();
  });
});
