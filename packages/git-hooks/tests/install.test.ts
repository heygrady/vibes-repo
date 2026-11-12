import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { applyBackup, install } from "../src/install.ts";
import { sh, tempRepo } from "./fixtures.ts";
import { tempDir } from "./temp.ts";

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
    const tree = join(tempDir("vibes-hooks-wt-"), "tree");
    sh(root, "worktree", "add", "-q", "-b", "chore/x", tree);
    expect(install(tree).at(-1)).toContain("this worktree only");
    expect(sh(tree, "config", "--get", "core.hooksPath")).toBe(".githooks");
    expect(sh(root, "config", "--get", "core.hooksPath")).toBe(".old-hooks");
  });

  it("applies the backup scope through the injected runner, and says what it excluded", () => {
    const root = tempRepo();
    mkdirSync(join(root, "node_modules"));
    const done = new Set<string>();
    const runner = {
      available: true,
      excluded: (paths: readonly string[]) => new Set(paths.filter((p) => done.has(p))),
      exclude: (paths: readonly string[]) => paths.forEach((p) => done.add(p)),
    };
    expect(applyBackup(root, runner)).toEqual(["excluded from Time Machine: node_modules"]);
    expect(applyBackup(root, runner)).toEqual([]);
  });
});
