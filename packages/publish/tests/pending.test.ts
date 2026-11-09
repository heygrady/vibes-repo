import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { findPackages, syncChangesets } from "../src/index.ts";
import { commit, read, sh, tempRepo, write } from "./fixtures.ts";

describe("findPackages", () => {
  it("finds a workspace the root names by path, such as skills/, with its folder as the tag", () => {
    const root = tempRepo();
    write(root, "package.json", JSON.stringify({ workspaces: ["packages/*", "skills"] }));
    write(root, "skills/package.json", JSON.stringify({ name: "@demo/skills", version: "0.1.0" }));
    expect(findPackages(root).find((p) => p.dir === "skills")).toMatchObject({
      folder: "skills",
      name: "@demo/skills",
    });
    const c = commit(root, "skills/work-loop/SKILL.md", "x", "feat(work-loop): x");
    expect(syncChangesets(root, findPackages(root))).toContain(".changeset/skills.md");
    expect(read(root, ".changeset/skills.md")).toContain(c.slice(0, 7));
  });
});

describe("syncChangesets", () => {
  it("counts docs commits for a content package (kind skills) as a patch, not for code", () => {
    const root = tempRepo();
    write(root, "package.json", JSON.stringify({ workspaces: ["packages/*", "skills"] }));
    write(
      root,
      "skills/package.json",
      JSON.stringify({ name: "@demo/skills", version: "0.1.0", vibes: { kind: "skills" } }),
    );
    commit(root, "skills/package.json", read(root, "skills/package.json"), "chore: add skills");
    commit(root, "packages/web/a.md", "a", "docs(web): a");
    const c = commit(root, "skills/work-loop/SKILL.md", "x", "docs(work-loop): x");
    expect(syncChangesets(root, findPackages(root))).toEqual([".changeset/skills.md"]);
    expect(read(root, ".changeset/skills.md")).toContain('"@demo/skills": patch');
    expect(read(root, ".changeset/skills.md")).toContain(c.slice(0, 7));
  });

  it("writes one changeset per package from its bumping commits", () => {
    const root = tempRepo();
    const a = commit(root, "packages/web/a.ts", "a", "feat(web): add a");
    commit(root, "packages/web/b.ts", "b", "docs(web): b");
    const c = commit(root, "packages/web/c.ts", "c", "fix(web): c\n\nBREAKING CHANGE: c moved");
    expect(syncChangesets(root, findPackages(root))).toEqual([".changeset/web.md"]);
    expect(read(root, ".changeset/web.md")).toBe(
      [
        "---",
        '"@demo/web": minor',
        "---",
        "",
        "Commits to packages/web since the start, kept by vibes-publish:",
        "",
        `- fix(web): c (BREAKING CHANGE) (${c.slice(0, 7)})`,
        `- feat(web): add a (${a.slice(0, 7)})`,
        "",
      ].join("\n"),
    );
  });

  it("keeps a uv member's changeset under .changeset/python/", () => {
    const root = tempRepo();
    commit(root, "packages/store/a.py", "a", "fix(store): a");
    expect(syncChangesets(root, findPackages(root))).toEqual([".changeset/python/store.md"]);
    expect(read(root, ".changeset/python/store.md")).toMatch(/^---\n"store": minor\n---/);
  });

  it("counts a commit for every package whose folder it touched, whatever its scope", () => {
    const root = tempRepo();
    write(root, "packages/web/x.ts", "x");
    write(root, "packages/store/y.py", "y");
    sh(root, "add", "-A");
    sh(root, "commit", "-q", "-m", "feat(store): move x into store");
    expect(syncChangesets(root, findPackages(root)).toSorted()).toEqual([
      ".changeset/python/store.md",
      ".changeset/web.md",
    ]);
  });

  it("changes nothing when up to date, and removes a changeset with nothing left", () => {
    const root = tempRepo();
    commit(root, "packages/web/a.ts", "a", "feat(web): a");
    syncChangesets(root, findPackages(root));
    expect(syncChangesets(root, findPackages(root))).toEqual([]);
    sh(root, "tag", "web@0.0.0");
    expect(syncChangesets(root, findPackages(root))).toEqual([".changeset/web.md"]);
    expect(existsSync(join(root, ".changeset/web.md"))).toBe(false);
  });
});
