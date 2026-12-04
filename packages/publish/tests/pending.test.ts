import { describe, expect, it } from "vite-plus/test";
import { findPackages, pendingFor, type Versioned } from "../src/index.ts";
import { commit, read, sh, tempRepo, write } from "./fixtures.ts";

const pkg = (root: string, folder: string): Versioned => {
  const found = findPackages(root).find((p) => p.folder === folder);
  if (!found) throw new Error(`no package ${folder}`);
  return found;
};

const headers = (root: string, folder: string) =>
  pendingFor(root, pkg(root, folder))?.commits.map((c) => c.header);

describe("findPackages", () => {
  it("finds a workspace the root names by path, such as skills/, with its folder as the tag", () => {
    const root = tempRepo();
    write(root, "package.json", JSON.stringify({ workspaces: ["packages/*", "skills"] }));
    write(root, "skills/package.json", JSON.stringify({ name: "@demo/skills", version: "0.1.0" }));
    expect(findPackages(root).find((p) => p.dir === "skills")).toMatchObject({
      folder: "skills",
      name: "@demo/skills",
    });
    commit(root, "skills/work-loop/SKILL.md", "x", "feat(work-loop): x");
    expect(headers(root, "skills")).toEqual(["feat(work-loop): x"]);
  });
});

describe("pendingFor", () => {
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
    commit(root, "skills/work-loop/SKILL.md", "x", "docs(work-loop): x");
    expect(pendingFor(root, pkg(root, "skills"))?.bump).toBe("patch");
    expect(headers(root, "skills")).toEqual(["docs(work-loop): x"]);
    expect(pendingFor(root, pkg(root, "web"))).toBeUndefined();
  });

  it("keeps a package's bumping commits, newest first, adjusted for 0.x", () => {
    const root = tempRepo();
    commit(root, "packages/web/a.ts", "a", "feat(web): add a");
    commit(root, "packages/web/b.ts", "b", "docs(web): b");
    commit(root, "packages/web/c.ts", "c", "fix(web): c\n\nBREAKING CHANGE: c moved");
    const p = pendingFor(root, pkg(root, "web"));
    expect(p?.bump).toBe("minor");
    expect(p?.base.label).toBe("the start");
    expect(p?.commits.map((c) => c.header)).toEqual(["fix(web): c", "feat(web): add a"]);
  });

  it("reads a uv member the same way, from 0.0.0 to at least a minor", () => {
    const root = tempRepo();
    commit(root, "packages/store/a.py", "a", "fix(store): a");
    expect(pendingFor(root, pkg(root, "store"))?.bump).toBe("minor");
  });

  it("counts a commit for every package whose folder it touched, whatever its scope", () => {
    const root = tempRepo();
    write(root, "packages/web/x.ts", "x");
    write(root, "packages/store/y.py", "y");
    sh(root, "add", "-A");
    sh(root, "commit", "-q", "-m", "feat(store): move x into store");
    expect(headers(root, "web")).toEqual(["feat(store): move x into store"]);
    expect(headers(root, "store")).toEqual(["feat(store): move x into store"]);
  });

  it("counts from the package's tag: nothing pending right after it", () => {
    const root = tempRepo();
    commit(root, "packages/web/a.ts", "a", "feat(web): a");
    expect(pendingFor(root, pkg(root, "web"))).toBeDefined();
    sh(root, "tag", "web@0.0.0");
    expect(pendingFor(root, pkg(root, "web"))).toBeUndefined();
  });
});
