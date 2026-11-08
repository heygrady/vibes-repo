import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { install } from "../src/install.ts";
import { sh, tempRepo } from "./fixtures.ts";

describe("install", () => {
  it("points the repo at .githooks", () => {
    const root = tempRepo();
    expect(install(root).at(-1)).toBe("hooks installed: .githooks (core.hooksPath)");
    expect(sh(root, "config", "--get", "core.hooksPath")).toBe(".githooks");
  });

  it("writes every hook it runs, pre-push included", () => {
    const root = tempRepo();
    install(root);
    for (const hook of ["pre-commit", "post-commit", "pre-push"])
      expect(readFileSync(join(root, ".githooks", hook), "utf8")).toContain(`vibes-hooks ${hook}`);
  });

  it("sets the hooks for a linked worktree only, leaving the main checkout's alone", () => {
    const root = tempRepo();
    sh(root, "config", "core.hooksPath", ".old-hooks");
    const tree = join(mkdtempSync(join(tmpdir(), "vibes-hooks-wt-")), "tree");
    sh(root, "worktree", "add", "-q", "-b", "chore/x", tree);
    expect(install(tree).at(-1)).toContain("this worktree only");
    expect(sh(tree, "config", "--get", "core.hooksPath")).toBe(".githooks");
    expect(sh(root, "config", "--get", "core.hooksPath")).toBe(".old-hooks");
  });
});
