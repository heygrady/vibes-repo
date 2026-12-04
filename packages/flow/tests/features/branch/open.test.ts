import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vite-plus/test";
import { branchNameProblem } from "../../../src/features/branch/name.ts";
import { openBranch } from "../../../src/features/branch/open.ts";
import { commit, sh, tempRepo, write } from "../../fixtures.ts";

beforeAll(() => {
  tempRepo.warm();
});

const now = new Date(2026, 10, 8, 14, 30);
const log = (root: string) => join(root, ".devnotes/log/2026-11-08.md");

describe("branch names", () => {
  it("accepts <type>/<slug> with a conventional type and rejects the rest", () => {
    expect(branchNameProblem("feat/my-feature")).toBeUndefined();
    expect(branchNameProblem("chore/release-pkg-doctor")).toBeUndefined();
    expect(branchNameProblem("chore/pkg-doctor-0.6")).toBeUndefined();
    expect(branchNameProblem("chore/a..b")).toContain("slug");
    expect(branchNameProblem("chore/a.")).toContain("slug");
    expect(branchNameProblem("feat")).toContain("not <type>/<slug>");
    expect(branchNameProblem("feat/a/b")).toContain("not <type>/<slug>");
    expect(branchNameProblem("wip/thing")).toContain("not a conventional type");
    expect(branchNameProblem("feat/My_Thing")).toContain("slug");
    expect(branchNameProblem("feat/")).toContain("slug");
  });
});

describe("a bad slug at the command", () => {
  it("exits 2 and names the rule, not bare usage", () => {
    const out = spawnSync(
      process.execPath,
      [join(import.meta.dirname, "../../../src/cli.ts"), "branch", "feat/My_Thing", "x"],
      { encoding: "utf8" },
    );
    expect(out.status).toBe(2);
    expect(out.stderr).toContain('rule "slug:');
  });
});

describe("openBranch", () => {
  it("on main: cuts from origin/main, pushes -u and writes BRANCH OPEN", () => {
    const { root, bare } = tempRepo();
    const r = openBranch(root, "feat/thing", "do the thing", now);
    expect(r).toEqual({ action: "opened", branch: "feat/thing", carried: 0, logFile: log(root) });
    expect(sh(root, "branch", "--show-current")).toBe("feat/thing");
    expect(sh(root, "rev-parse", "@{u}")).toBe(sh(root, "rev-parse", "HEAD"));
    expect(sh(bare, "branch", "--list", "feat/thing")).toContain("feat/thing");
    expect(readFileSync(log(root), "utf8")).toContain(
      "- BRANCH OPEN: feat/thing, do the thing, 14:30; agents commit here",
    );
  });

  it("cuts from origin/main, not from a local main that is behind", () => {
    const { root, bare } = tempRepo();
    const other = tempClone(bare);
    commit(other, "new.txt", "n", "feat: upstream work");
    sh(other, "push", "-q", "origin", "main");
    openBranch(root, "feat/thing", "x", now);
    expect(sh(root, "log", "-1", "--format=%s")).toBe("feat: upstream work");
  });

  it("carries modified tracked files over and ignores untracked ones", () => {
    const { root } = tempRepo();
    write(root, "package.json", `{ "name": "changed" }\n`);
    write(root, "scratch.txt", "untracked");
    const r = openBranch(root, "feat/thing", "x", now);
    expect(r.carried).toBe(1);
    expect(sh(root, "status", "--porcelain")).toContain("M package.json");
    expect(existsSync(join(root, "scratch.txt"))).toBe(true);
  });

  it("on a feature branch: joins and changes nothing, even for another name", () => {
    const { root } = tempRepo();
    openBranch(root, "feat/first", "x", now);
    const before = sh(root, "status", "--porcelain");
    expect(openBranch(root, "feat/other", "y", now)).toEqual({
      action: "joined",
      branch: "feat/first",
      carried: 0,
    });
    expect(sh(root, "branch", "--show-current")).toBe("feat/first");
    expect(sh(root, "branch", "--list", "feat/other")).toBe("");
    expect(sh(root, "status", "--porcelain")).toBe(before);
  });

  it("refuses an existing branch name, a detached HEAD and a bad name or missing text", () => {
    const { root } = tempRepo();
    sh(root, "branch", "feat/taken");
    expect(() => openBranch(root, "feat/taken", "x", now)).toThrow(/branch-exists/);
    expect(() => openBranch(root, "nope", "x", now)).toThrow(AggregateError);
    expect(() => openBranch(root, "feat/ok", " ", now)).toThrow(AggregateError);
    sh(root, "switch", "-q", "--detach");
    expect(() => openBranch(root, "feat/ok", "x", now)).toThrow(/on-main/);
  });

  it("fails clearly when there is no remote", () => {
    const { root } = tempRepo();
    sh(root, "remote", "remove", "origin");
    expect(() => openBranch(root, "feat/ok", "x", now)).toThrow(/git fetch/);
  });
});

function tempClone(bare: string): string {
  const { root } = tempRepo();
  sh(root, "remote", "set-url", "origin", bare);
  sh(root, "fetch", "-q", "origin");
  sh(root, "reset", "-q", "--hard", "origin/main");
  return root;
}
