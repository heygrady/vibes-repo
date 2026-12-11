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
  it("on main: cuts from origin/main, commits BRANCH OPEN alone with its trailer, pushes -u", () => {
    const { root, bare } = tempRepo();
    const r = openBranch(root, "feat/thing", "do the thing", now);
    const head = sh(root, "rev-parse", "HEAD");
    expect(r).toEqual({
      action: "opened",
      branch: "feat/thing",
      carried: 0,
      logFile: log(root),
      commit: head,
    });
    expect(sh(root, "branch", "--show-current")).toBe("feat/thing");
    expect(sh(root, "rev-parse", "@{u}")).toBe(head);
    expect(sh(bare, "rev-parse", "feat/thing")).toBe(head);
    expect(sh(root, "status", "--porcelain")).toBe("");
    expect(sh(root, "log", "-1", "--format=%s%n%(trailers:key=Vibes-Flow,valueonly)")).toBe(
      "docs(devnotes): open feat/thing\nopen feat/thing",
    );
    expect(sh(root, "show", "--name-only", "--format=", "HEAD")).toBe(
      ".devnotes/log/2026-11-08.md",
    );
    expect(sh(root, "show", "HEAD:.devnotes/log/2026-11-08.md")).toContain(
      "- BRANCH OPEN: feat/thing, do the thing, 14:30; agents commit here",
    );
  });

  it("commits only its own line when the day file carries other sessions' uncommitted lines", () => {
    const { root } = tempRepo();
    commit(root, ".devnotes/log/2026-11-08.md", "# 2026-11-08\n\n- morning: kept\n", "docs: log");
    sh(root, "push", "-q", "origin", "main");
    write(
      root,
      ".devnotes/log/2026-11-08.md",
      "# 2026-11-08\n\n- morning: kept\n- other: theirs\n",
    );
    write(root, "package.json", `{ "name": "staged" }\n`);
    sh(root, "add", "package.json");
    openBranch(root, "feat/thing", "x", now);
    expect(sh(root, "show", "--name-only", "--format=", "HEAD")).toBe(
      ".devnotes/log/2026-11-08.md",
    );
    expect(sh(root, "show", "HEAD:.devnotes/log/2026-11-08.md")).toBe(
      "# 2026-11-08\n\n- morning: kept\n- BRANCH OPEN: feat/thing, x, 14:30; agents commit here, release ceremony announced before merge.",
    );
    // Theirs stays theirs: still in the working copy, uncommitted; the staged file stays staged.
    expect(readFileSync(log(root), "utf8")).toContain("- other: theirs\n- BRANCH OPEN: feat/thing");
    expect(sh(root, "diff", "--", ".devnotes/log/2026-11-08.md")).toContain("+- other: theirs");
    expect(sh(root, "diff", "--cached", "--name-only")).toBe("package.json");
  });

  it("commits only the heading and its line when the day file is new and untracked with others' lines", () => {
    const { root } = tempRepo();
    write(root, ".devnotes/log/2026-11-08.md", "# 2026-11-08\n\n- other: theirs\n");
    openBranch(root, "feat/thing", "x", now);
    expect(sh(root, "show", "HEAD:.devnotes/log/2026-11-08.md")).toBe(
      "# 2026-11-08\n\n- BRANCH OPEN: feat/thing, x, 14:30; agents commit here, release ceremony announced before merge.",
    );
    expect(sh(root, "diff", "--", ".devnotes/log/2026-11-08.md")).toContain("+- other: theirs");
  });

  it("cuts from origin/main, not from a local main that is behind", () => {
    const { root, bare } = tempRepo();
    const other = tempClone(bare);
    commit(other, "new.txt", "n", "feat: upstream work");
    sh(other, "push", "-q", "origin", "main");
    openBranch(root, "feat/thing", "x", now);
    expect(sh(root, "log", "-1", "--format=%s", "HEAD~1")).toBe("feat: upstream work");
  });

  it("carries modified tracked files over and ignores untracked ones", () => {
    const { root } = tempRepo();
    write(root, "package.json", `{ "name": "changed" }\n`);
    write(root, "scratch.txt", "untracked");
    const r = openBranch(root, "feat/thing", "x", now);
    expect(r.carried).toBe(1);
    expect(sh(root, "status", "--porcelain")).toContain("M package.json");
    expect(sh(root, "show", "--name-only", "--format=", "HEAD")).toBe(
      ".devnotes/log/2026-11-08.md",
    );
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

  it("on main: refuses while another session's branch is open on origin, names it, and stays on main", () => {
    const { root, bare } = tempRepo();
    const other = tempClone(bare);
    openBranch(other, "feat/first", "theirs", now);
    expect(() => openBranch(root, "feat/second", "mine", now)).toThrow(
      /refused \(branch-open\)[\s\S]*commit there[\s\S]*feat\/first/,
    );
    expect(sh(root, "branch", "--show-current")).toBe("main");
    expect(sh(root, "branch", "--list", "feat/second")).toBe("");
  });

  it("on main: refuses over a local open branch someone switched away from", () => {
    const { root } = tempRepo();
    openBranch(root, "feat/first", "x", now);
    sh(root, "switch", "-q", "main");
    expect(() => openBranch(root, "feat/second", "y", now)).toThrow(
      /branch-open[\s\S]*feat\/first/,
    );
    expect(sh(root, "branch", "--show-current")).toBe("main");
  });

  it("opens a second branch with force, and ignores landed or hand-cut branches", () => {
    const { root, bare } = tempRepo();
    const other = tempClone(bare);
    openBranch(other, "feat/first", "theirs", now);
    expect(openBranch(root, "feat/second", "mine", now, { force: true })).toMatchObject({
      action: "opened",
      branch: "feat/second",
    });
    // feat/first lands: merged into main with a merge commit, as the ceremony does.
    sh(other, "switch", "-q", "main");
    sh(other, "merge", "-q", "--no-ff", "-m", "Merge feat/first", "feat/first");
    sh(other, "push", "-q", "origin", "main");
    sh(root, "switch", "-q", "main");
    sh(root, "branch", "-q", "-D", "feat/second");
    sh(root, "push", "-q", "origin", "--delete", "feat/second");
    sh(root, "branch", "fix/by-hand"); // no open commit: not a hot branch
    expect(openBranch(root, "feat/third", "z", now)).toMatchObject({ action: "opened" });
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

  it("fails clearly when there is no remote in a GitHub-mode repo: never a local main", () => {
    const { root } = tempRepo();
    const vibes = {
      kind: "library",
      visibility: "private",
      publish: { strategy: "tags", remote: "origin", push: true, prs: true },
      environments: { local: {}, ci: {} },
    };
    write(root, "vibes.json", JSON.stringify(vibes));
    sh(root, "add", "vibes.json");
    sh(root, "commit", "-q", "-m", "chore: github mode");
    sh(root, "remote", "remove", "origin");
    expect(() => openBranch(root, "feat/ok", "x", now)).toThrow(
      /refused \(no-remote\)[\s\S]*publish.remote to "none"[\s\S]*no remote named origin/,
    );
    expect(sh(root, "branch", "--show-current")).toBe("main");
  });

  it("outside GitHub mode, with no such remote, works local-only: cuts from local main, fetches and pushes nothing", () => {
    const { root } = tempRepo();
    sh(root, "remote", "remove", "origin");
    const main = sh(root, "rev-parse", "main");
    expect(openBranch(root, "feat/ok", "x", now)).toMatchObject({ action: "opened" });
    expect(sh(root, "rev-parse", "HEAD~1")).toBe(main);
    expect(sh(root, "for-each-ref", "refs/remotes")).toBe("");
  });
});

function tempClone(bare: string): string {
  const { root } = tempRepo();
  sh(root, "remote", "set-url", "origin", bare);
  sh(root, "fetch", "-q", "origin");
  sh(root, "reset", "-q", "--hard", "origin/main");
  return root;
}
