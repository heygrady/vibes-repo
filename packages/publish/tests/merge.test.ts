import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { deleteMergedBranch, mergePullRequest, onRemote } from "../src/index.ts";
import { commit, sh, tempRepo } from "./fixtures.ts";

/** A repo with a bare origin and `feat/x` pushed with one commit; a stub gh that merges it on origin. */
function setup() {
  const root = tempRepo();
  const bare = mkdtempSync(join(tmpdir(), "vibes-publish-remote-"));
  sh(bare, "init", "-q", "--bare", "-b", "main");
  sh(root, "remote", "add", "origin", bare);
  sh(root, "push", "-q", "origin", "main");
  sh(root, "switch", "-q", "-c", "feat/x");
  commit(root, "a.txt", "a", "feat: a");
  sh(root, "push", "-q", "-u", "origin", "feat/x");
  const bin = mkdtempSync(join(tmpdir(), "vibes-publish-gh-"));
  const log = join(bin, "gh.log");
  writeFileSync(log, "");
  writeFileSync(
    join(bin, "gh"),
    `#!/bin/sh
echo "$*" >> "${log}"
d=$(mktemp -d); git clone -q "${bare}" "$d" && cd "$d" && git -c user.email=t@e -c user.name=T merge -q --no-ff origin/feat/x -m merge && git push -q origin HEAD:main
`,
  );
  chmodSync(join(bin, "gh"), 0o755);
  return {
    root,
    vars: { ...process.env, PATH: `${bin}:${process.env.PATH}`, VIBES_HOOKS: "off" },
    calls: () => readFileSync(log, "utf8").trim().split("\n"),
  };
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

  it("never passes --admin", () => {
    const src = readFileSync(join(import.meta.dirname, "../src/merge.ts"), "utf8");
    expect(src.replace(/\/\*\*[\s\S]*?\*\//g, "")).not.toContain("--admin");
  });
});
