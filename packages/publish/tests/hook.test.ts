import { describe, expect, it } from "vite-plus/test";
import { changesetPass } from "../src/index.ts";
import { commit, sh, tempRepo, write } from "./fixtures.ts";

const log = (root: string) => sh(root, "log", "--format=%s");

describe("the changeset pass (post-commit)", () => {
  it("commits the updated changeset after a bumping commit, and only that file", () => {
    const root = tempRepo();
    write(root, "notes.txt", "someone else's staged work");
    sh(root, "add", "notes.txt");
    write(root, "packages/web/a.ts", "a");
    sh(root, "add", "packages/web/a.ts");
    sh(root, "commit", "-q", "-m", "feat(web): add a", "--", "packages/web/a.ts");
    const lines = changesetPass(root, sh(root, "rev-parse", "HEAD"));
    expect(lines).toEqual([
      expect.stringMatching(/chore\(web\): update changeset \(\.changeset\/web\.md\)$/),
    ]);
    expect(log(root).split("\n").slice(0, 2)).toEqual([
      "chore(web): update changeset",
      "feat(web): add a",
    ]);
    expect(sh(root, "show", "--name-only", "--format=", "HEAD")).toBe(".changeset/web.md");
    expect(sh(root, "log", "-1", "--format=%b")).toContain(
      "@demo/web minor from 1 commit(s) since the start",
    );
    expect(sh(root, "diff", "--cached", "--name-only")).toBe("notes.txt");
  });

  it("does nothing for a commit that does not bump", () => {
    const root = tempRepo();
    const sha = commit(root, "packages/web/a.md", "a", "docs(web): a");
    expect(changesetPass(root, sha)).toEqual([]);
    expect(log(root)).toBe("docs(web): a\nchore: init");
  });

  it("commits a changeset for a docs commit in a content package (kind skills)", () => {
    const root = tempRepo();
    write(root, "package.json", JSON.stringify({ workspaces: ["packages/*", "skills"] }));
    write(
      root,
      "skills/package.json",
      JSON.stringify({ name: "@demo/skills", version: "0.1.0", vibes: { kind: "skills" } }),
    );
    sh(root, "add", ".");
    sh(root, "commit", "-q", "-m", "chore: add skills");
    const sha = commit(root, "skills/work-loop/SKILL.md", "x", "docs(work-loop): x");
    expect(changesetPass(root, sha)).toEqual([
      expect.stringMatching(/chore\(skills\): update changeset \(\.changeset\/skills\.md\)$/),
    ]);
    expect(sh(root, "log", "-1", "--format=%b")).toContain("@demo/skills patch from 1 commit(s)");
  });

  it("does nothing in a repo without .changeset/config.json", () => {
    const root = tempRepo();
    sh(root, "rm", "-q", ".changeset/config.json");
    const sha = commit(root, "packages/web/a.ts", "a", "feat(web): a");
    expect(changesetPass(root, sha)).toEqual([]);
  });

  it("does nothing for its own commits", () => {
    const root = tempRepo();
    const sha = commit(root, "packages/web/a.ts", "a", "feat(web): a");
    process.env.VIBES_PUBLISH_COMMIT = "1";
    try {
      expect(changesetPass(root, sha)).toEqual([]);
    } finally {
      delete process.env.VIBES_PUBLISH_COMMIT;
    }
  });
});
