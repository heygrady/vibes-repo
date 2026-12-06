import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { deleteMergedBranch, mergePullRequest, onRemote } from "../src/index.ts";
import { commit, remoteRepo, sh, stubGh } from "./fixtures.ts";

/** A repo with a bare origin and `feat/x` pushed with one commit; a stub gh that merges it on origin. */
function setup() {
  const { root, bare } = remoteRepo();
  sh(root, "switch", "-q", "-c", "feat/x");
  commit(root, "a.txt", "a", "feat: a");
  sh(root, "push", "-q", "-u", "origin", "feat/x");
  return { root, bare, ...stubGh({ merge: { bare, branch: "feat/x" } }) };
}

describe("merge and clean up", () => {
  it("merges with --merge only, lands on a pulled main and returns the merge commit", () => {
    const { root, vars, calls } = setup();
    const sha = mergePullRequest(root, 7, { vars });
    expect(calls()).toEqual(["pr merge 7 --merge"]);
    expect(sh(root, "branch", "--show-current")).toBe("main");
    expect(sha).toBe(sh(root, "rev-parse", "HEAD"));
    expect(sh(root, "log", "-1", "--format=%s")).toBe("merge");
  });

  it("deletes the branch locally and on origin and verifies it", () => {
    const { root, vars } = setup();
    mergePullRequest(root, "feat/x", { vars });
    expect(onRemote(root, "feat/x")).toBe(true);
    deleteMergedBranch(root, "feat/x", { vars });
    expect(onRemote(root, "feat/x")).toBe(false);
    expect(sh(root, "branch", "--list", "feat/x")).toBe("");
    expect(sh(root, "branch", "-r", "--list", "origin/feat/x")).toBe("");
  });

  it("is happy when the branch is already gone from either place", () => {
    const { root, vars } = setup();
    mergePullRequest(root, "feat/x", { vars });
    sh(root, "push", "-q", "origin", "--delete", "feat/x");
    expect(() => deleteMergedBranch(root, "feat/x", { vars })).not.toThrow();
  });

  it("prunes a tracking ref left by a branch the remote deleted itself", () => {
    const { root, bare, vars } = setup();
    mergePullRequest(root, "feat/x", { vars });
    sh(bare, "branch", "-q", "-D", "feat/x");
    expect(sh(root, "branch", "-r", "--list", "origin/feat/x")).not.toBe("");
    deleteMergedBranch(root, "feat/x", { vars });
    expect(sh(root, "branch", "-r", "--list", "origin/feat/x")).toBe("");
  });

  it("never passes --admin", () => {
    const src = readFileSync(join(import.meta.dirname, "../src/merge.ts"), "utf8");
    expect(src.replace(/\/\*\*[\s\S]*?\*\//g, "")).not.toContain("--admin");
  });
});
