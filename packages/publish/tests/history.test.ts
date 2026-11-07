import { describe, expect, it } from "vite-plus/test";
import { commitsSince, findPackages, lastBump } from "../src/index.ts";
import { commit, NODE_MANIFEST, sh, tempRepo } from "./fixtures.ts";

const web = (root: string) => findPackages(root).find((p) => p.folder === "web")!;

describe("the last version bump", () => {
  it("is the start when the version was never changed", () => {
    const root = tempRepo();
    expect(lastBump(root, web(root))).toEqual({ label: "the start" });
  });

  it("is the tag <folder>@<version> when there is one", () => {
    const root = tempRepo();
    sh(root, "tag", "web@0.0.0");
    expect(lastBump(root, web(root))).toEqual({ ref: "web@0.0.0", label: "web@0.0.0" });
  });

  it("is the commit that changed the version, not one that only moved the line", () => {
    const root = tempRepo();
    const bumped = commit(
      root,
      "packages/web/package.json",
      NODE_MANIFEST.replace("0.0.0", "0.1.0"),
      "chore(version): web@0.1.0",
    );
    const sorted = `{\n  "version": "0.1.0",\n  "name": "@demo/web",\n  "private": true\n}\n`;
    commit(root, "packages/web/package.json", sorted, "style(web): format");
    expect(lastBump(root, web(root)).ref).toBe(bumped);
  });
});

describe("commits since the last bump", () => {
  it("are the conventional commits touching the folder, newest first", () => {
    const root = tempRepo();
    commit(root, "packages/web/a.ts", "a", "feat(web): add a");
    commit(root, "packages/store/b.py", "b", "feat(store): add b");
    commit(root, "packages/web/c.ts", "c", "not conventional");
    commit(root, "packages/web/d.ts", "d", "fix(web): d");
    const pkg = web(root);
    expect(commitsSince(root, pkg, lastBump(root, pkg)).map((c) => c.header)).toEqual([
      "fix(web): d",
      "feat(web): add a",
      "chore: init",
    ]);
  });
});
