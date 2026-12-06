import { chmodSync, existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { planVersions, tagName } from "@heygrady/publish";
import { beforeAll, describe, expect, it } from "vite-plus/test";
import { ceremony } from "../../../src/features/ceremony/ceremony.ts";
import { versionOrUndo } from "../../../src/features/ceremony/version-step.ts";
import { readRecord } from "../../../src/features/ceremony/resume.ts";
import { githubMode } from "../../../src/features/land/mode.ts";
import { inLinkedWorktree } from "../../../src/git.ts";
import { commit, sh, stubGh, templated, tempRepo, write } from "../../fixtures.ts";
import { tempDir } from "../../temp.ts";
import { branchWork, fast, green, logFile, now, passing, withPending } from "./work.ts";

const watch = { pollSeconds: 0, polls: 3, appearPolls: 0 };
const ok = { databaseId: 1, status: "completed", conclusion: "success", workflowName: "Release" };

/** tecmo's `vibes.json`: no registry (`strategy: none`) with PRs on. */
const TECMO_STRATEGY = JSON.stringify({
  kind: "workbench",
  visibility: "private",
  publish: { strategy: "none", remote: "origin", push: true, prs: true },
  environments: { local: {} },
});

/** feat/x in a `strategy: none` + `prs: true` repo, pushed, with the main tree back on main. */
function buildGithubNone() {
  const w = branchWork();
  write(w.root, "vibes.json", TECMO_STRATEGY);
  write(w.root, ".github/workflows/ci.yml", "on: pull_request\n");
  sh(w.root, "add", ".");
  sh(w.root, "commit", "-q", "-m", "chore(repo): GitHub mode");
  sh(w.root, "push", "-q", "origin", "feat/x");
  sh(w.root, "switch", "-q", "main");
  return w;
}
const githubNone = templated(buildGithubNone);

/** A linked worktree of `root` on `branch`, in its own temp folder. */
function worktree(root: string, branch: string): string {
  const dir = join(tempDir("vibes-flow-wt-"), "wt");
  sh(root, "worktree", "add", "-q", dir, branch);
  return dir;
}

beforeAll(() => {
  githubNone.warm();
  withPending.warm();
  tempRepo.warm();
});

describe("what GitHub mode is", () => {
  it("is `publish.prs`, whatever the strategy: `none` with `prs: true` is GitHub mode", () => {
    const { root } = githubNone();
    expect(githubMode(worktree(root, "feat/x"))).toBe(true);
  });
});

describe("the ceremony from a linked worktree, in GitHub mode", () => {
  it("lands the worktree's branch, leaves the main tree and the tags alone, and cuts --next", () => {
    const { root, bare } = githubNone();
    const wt = worktree(root, "feat/x");
    expect(inLinkedWorktree(wt)).toBe(true);
    expect(inLinkedWorktree(root)).toBe(false);
    const tagsBefore = sh(root, "tag", "--list");
    const gh = stubGh(green, {
      created: green,
      merge: { branch: "feat/x", bare },
      runs: [ok],
    });
    const r = ceremony(wt, {
      env: gh.env,
      shell: passing,
      now,
      wait: fast,
      watch,
      next: { name: "feat/y", what: "the next thing" },
    });
    expect(r.landed).toBeDefined();
    expect(r.next).toBe("feat/y");
    // The worktree is on the new branch, cut from the merged origin/main.
    expect(sh(wt, "branch", "--show-current")).toBe("feat/y");
    expect(sh(wt, "merge-base", "--is-ancestor", "origin/main", "HEAD")).toBe("");
    // The merged branch is gone here and on origin; the main tree never moved.
    expect(sh(root, "branch", "--list", "feat/x")).toBe("");
    expect(sh(bare, "branch", "--list", "feat/x")).toBe("");
    expect(sh(root, "branch", "--show-current")).toBe("main");
    // Nothing versioned on the branch: no tags, no chore(version) commits.
    expect(sh(root, "tag", "--list")).toBe(tagsBefore);
    expect(sh(wt, "log", "--format=%s", "origin/main..HEAD")).not.toContain("chore(version)");
    // The ceremony's record is the worktree's own, and it is cleared.
    expect(readRecord(wt)).toBeUndefined();
    expect(
      sh(wt, "grep", "-h", "RELEASE CEREMONY done", "origin/main", "--", ".devnotes/log"),
    ).toContain("RELEASE CEREMONY done: feat/x");
  });

  it("without --next leaves the worktree on a detached origin/main, nothing lost", () => {
    const { root, bare } = githubNone();
    const wt = worktree(root, "feat/x");
    const gh = stubGh(green, { created: green, merge: { branch: "feat/x", bare }, runs: [ok] });
    ceremony(wt, { env: gh.env, shell: passing, now, wait: fast, watch });
    expect(sh(wt, "branch", "--show-current")).toBe("");
    expect(sh(wt, "rev-parse", "HEAD")).toBe(sh(bare, "rev-parse", "main"));
  });
});

describe("the ceremony refuses before changing anything", () => {
  it("from a linked worktree outside GitHub mode (it would version and tag, and tags are shared)", () => {
    const { root } = withPending();
    sh(root, "switch", "-q", "main");
    const wt = worktree(root, "feat/x");
    const head = sh(wt, "rev-parse", "HEAD");
    const tags = sh(root, "tag", "--list");
    expect(() => ceremony(wt, { now, shell: passing, wait: fast })).toThrow(/refused \(worktree\)/);
    expect(sh(wt, "rev-parse", "HEAD")).toBe(head);
    expect(sh(root, "tag", "--list")).toBe(tags);
    expect(existsSync(logFile(wt)) ? readFileSync(logFile(wt), "utf8") : "").not.toContain(
      "RELEASE CEREMONY",
    );
    expect(readRecord(wt)).toBeUndefined();
  });

  it("when a version it would tag already has its tag, before announcing, naming the tags", () => {
    const { root } = withPending();
    const plan = planVersions(root);
    expect(plan.length).toBeGreaterThan(0);
    const taken = tagName(plan[0]!.pkg, plan[0]!.to);
    sh(root, "tag", "-a", taken, "-m", taken);
    const head = sh(root, "rev-parse", "HEAD");
    expect(() => ceremony(root, { now, shell: passing, wait: fast })).toThrow(
      new RegExp(`refused \\(tags-taken\\)[\\s\\S]*${taken.replace(".", "\\.")}`),
    );
    expect(sh(root, "rev-parse", "HEAD")).toBe(head);
    expect(sh(root, "tag", "--list")).toBe(taken);
    expect(readFileSync(logFile(root), "utf8")).not.toContain("RELEASE CEREMONY");
    expect(readRecord(root)).toBeUndefined();
  });
});

describe("a failed version step is undone", () => {
  it("deletes the tags and drops the version commits the step made before it failed", () => {
    const { root } = withPending();
    // A second pending package whose manifest cannot be written: the step fails after the first.
    write(root, "packages/b/package.json", `{ "name": "@d/b", "version": "0.1.0" }\n`);
    sh(root, "add", ".");
    sh(root, "commit", "-q", "-m", "chore: init b");
    commit(root, "packages/b/y.ts", "y", "feat(b): add y");
    const plan = planVersions(root);
    expect(plan.map((v) => v.pkg.folder).toSorted()).toEqual(["a", "b"]);
    const second = plan.map((v) => v.pkg.folder).toSorted()[1]!;
    chmodSync(join(root, "packages", second, "package.json"), 0o444);
    const head = sh(root, "rev-parse", "HEAD");
    const tags = sh(root, "tag", "--list");
    try {
      expect(() => versionOrUndo(root, plan)).toThrow(/the version step was undone/);
    } finally {
      chmodSync(join(root, "packages", second, "package.json"), 0o644);
    }
    expect(sh(root, "rev-parse", "HEAD")).toBe(head);
    expect(sh(root, "tag", "--list")).toBe(tags);
    expect(sh(root, "status", "--porcelain")).toBe("");
  });
});
