import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { ceremony } from "../../../src/features/ceremony/ceremony.ts";
import { readRecord } from "../../../src/features/ceremony/resume.ts";
import type { Shell } from "../../../src/features/ceremony/shell.ts";
import { commit, sh, stubGh, tempRepo, write } from "../../fixtures.ts";

const now = new Date(2026, 10, 8, 16, 0);
const ok = { status: "COMPLETED", conclusion: "SUCCESS" };
const green = {
  state: "OPEN",
  number: 21,
  url: "https://github.com/o/r/pull/21",
  mergeable: "MERGEABLE",
  statusCheckRollup: [ok],
};
const passing: Shell = () => ({ status: 0, output: "" });
const fast = { pollSeconds: 0, polls: 3, emptyPolls: 0 };
const logFile = (root: string) => join(root, ".devnotes/log/2026-11-08.md");

const TEMPLATE =
  "<!-- note -->\n\n## Summary\n\nWhat this does.\n\n## Changes\n\n- Area: what.\n\n## Validation\n\n- [ ] checks\n\n## Gates touched\n\nNone.\n\n## Artifacts and cross-repo links\n\nNone.\n";

/** feat/x with a BRANCH OPEN line, a PR template, one feature commit, pushed. */
function branchWork() {
  const { root, bare } = tempRepo();
  write(root, ".github/pull_request_template.md", TEMPLATE);
  sh(root, "add", ".");
  sh(root, "commit", "-q", "-m", "chore: template");
  sh(root, "push", "-q", "origin", "main");
  sh(root, "switch", "-q", "-c", "feat/x");
  write(
    root,
    ".devnotes/log/2026-11-08.md",
    "# 2026-11-08\n\n- BRANCH OPEN: feat/x, make the thing, 09:00; agents commit here, release ceremony announced before merge.\n",
  );
  sh(root, "add", ".");
  sh(root, "commit", "-q", "-m", "docs(devnotes): open feat/x");
  commit(root, "a.txt", "a", "feat(a): add the thing");
  sh(root, "push", "-q", "-u", "origin", "feat/x");
  return { root, bare };
}

const stub = (bare: string, extra: object = {}) =>
  stubGh(undefined, { created: green, merge: { branch: "feat/x", bare }, ...extra });

/** feat/x with a kept changeset that makes @d/a a pending minor bump. */
function withPending() {
  const w = branchWork();
  write(w.root, "package.json", `{ "name": "demo", "private": true }\n`);
  write(w.root, ".changeset/config.json", "{}\n");
  write(w.root, "packages/a/package.json", `{ "name": "@d/a", "version": "0.1.0" }\n`);
  sh(w.root, "add", ".");
  sh(w.root, "commit", "-q", "-m", "chore: init a");
  commit(w.root, "packages/a/x.ts", "x", "feat(a): add x");
  sh(w.root, "push", "-q", "origin", "feat/x");
  return w;
}

describe("the version step", () => {
  it("skips with version: false (--skip-version) and says which packages are pending", () => {
    const { root, bare } = withPending();
    const said: string[] = [];
    ceremony(root, {
      env: stub(bare).env,
      shell: passing,
      now,
      wait: fast,
      version: false,
      say: (l) => said.push(l),
    });
    expect(said.find((l) => l.startsWith("version:"))).toBe(
      "version: skipped (pending: @d/a minor; drop --skip-version to version them)",
    );
    expect(sh(root, "log", "--format=%s", "main").includes("chore(version)")).toBe(false);
  });

  it("versions by default", () => {
    const { root, bare } = withPending();
    const said: string[] = [];
    ceremony(root, {
      env: stub(bare).env,
      shell: passing,
      now,
      wait: fast,
      version: true,
      say: (l) => said.push(l),
    });
    expect(said.find((l) => l.startsWith("version:"))).toContain("chore(version): a@0.2.0");
  });
});

describe("ceremony", () => {
  it("runs every step to a merged PR, a clean-up everywhere and an uncommitted done line", () => {
    const { root, bare } = branchWork();
    const gh = stub(bare);
    const said: string[] = [];
    const r = ceremony(root, {
      env: gh.env,
      shell: passing,
      now,
      wait: fast,
      say: (l) => said.push(l),
    });
    expect(r.steps).toEqual([
      "announce",
      "clean",
      "pin",
      "gate",
      "version",
      "pr",
      "wait",
      "finish",
      "release",
      "next",
    ]);
    expect(r).toMatchObject({ branch: "feat/x", pr: 21 });
    expect(sh(root, "branch", "--show-current")).toBe("main");
    expect(sh(root, "ls-remote", "--heads", "origin", "feat/x")).toBe("");
    expect(readRecord(root)).toBeUndefined();
    expect(readFileSync(logFile(root), "utf8")).toContain("RELEASE CEREMONY: feat/x, 16:00");
    expect(sh(root, "status", "--porcelain")).toContain(".devnotes/log/2026-11-08.md");
    expect(said.join("\n")).toContain("the done line is uncommitted on main");
    expect(gh.calls().join("\n")).not.toContain("--admin");
  });

  it("fills the PR body from the template, the branch's purpose and its commits", () => {
    const { root, bare } = branchWork();
    const gh = stub(bare);
    ceremony(root, { env: gh.env, shell: passing, now, wait: fast });
    const body = gh.body();
    expect(body).not.toContain("<!--");
    expect(body).toContain("## Summary\n\nmake the thing");
    expect(body).toContain("- feat(a): add the thing");
    expect(body).toContain("- [x] `yarn check` and `yarn test` passed");
    expect(body).toContain("## Gates touched\n\nNone.");
    expect(gh.calls().some((c) => c.startsWith("pr create --head feat/x --title"))).toBe(true);
  });

  it("with --next: cuts the next branch, makes the done line its first commit and pushes", () => {
    const { root, bare } = branchWork();
    const r = ceremony(root, {
      env: stub(bare).env,
      shell: passing,
      now,
      wait: fast,
      next: { name: "feat/y", what: "the next thing" },
    });
    expect(r.next).toBe("feat/y");
    expect(sh(root, "branch", "--show-current")).toBe("feat/y");
    expect(sh(root, "status", "--porcelain")).toBe("");
    expect(sh(root, "log", "-1", "--format=%s")).toBe("docs(devnotes): close feat/x, open feat/y");
    expect(sh(root, "rev-parse", "HEAD")).toBe(sh(bare, "rev-parse", "feat/y"));
    const log = readFileSync(logFile(root), "utf8");
    expect(log).toContain("RELEASE CEREMONY done: feat/x -> main");
    expect(log).toContain("BRANCH OPEN: feat/y, the next thing, 16:00");
  });

  it("stops at a failing gate with the record in place and resumes at that step", () => {
    const { root, bare } = branchWork();
    const gh = stub(bare);
    let broken = true;
    const shell: Shell = (_r, _c, args) =>
      broken && args[0] === "test" ? { status: 1, output: "1 failed" } : { status: 0, output: "" };
    expect(() => ceremony(root, { env: gh.env, shell, now, wait: fast })).toThrow(
      /gate-failed[\s\S]*1 failed/,
    );
    // Nothing is versioned or tagged before the gate, so a resume's re-pin lands in the tags.
    expect(readRecord(root)?.done).toEqual(["announce", "clean", "pin"]);
    expect(gh.calls().filter((c) => c.startsWith("pr create"))).toEqual([]);
    broken = false;
    const r = ceremony(root, { env: gh.env, shell, now, wait: fast });
    expect(r.steps).toEqual(["gate", "version", "pr", "wait", "finish", "release", "next"]);
    expect(readFileSync(logFile(root), "utf8").match(/RELEASE CEREMONY: feat\/x/g)).toHaveLength(1);
  });

  it("names the failing check's URL on a red check and merges nothing", () => {
    const { root, bare } = branchWork();
    const red = {
      ...green,
      statusCheckRollup: [
        { status: "COMPLETED", conclusion: "FAILURE", detailsUrl: "https://ci/run/9" },
      ],
    };
    const gh = stub(bare, { created: red });
    expect(() => ceremony(root, { env: gh.env, shell: passing, now, wait: fast })).toThrow(
      /red-ci[\s\S]*https:\/\/ci\/run\/9/,
    );
    expect(gh.calls().filter((c) => c.startsWith("pr merge"))).toEqual([]);
    expect(readRecord(root)?.done).toContain("pr");
    expect(sh(root, "branch", "--list", "feat/x")).toContain("feat/x");
  });

  it("times out waiting on pending checks", () => {
    const { root, bare } = branchWork();
    const pending = { ...green, statusCheckRollup: [{ status: "IN_PROGRESS" }] };
    expect(() =>
      ceremony(root, {
        env: stub(bare, { created: pending }).env,
        shell: passing,
        now,
        wait: fast,
      }),
    ).toThrow(/ci-timeout/);
  });

  it("refuses a dirty tree before the announce, and before a resume goes on", () => {
    const { root, bare } = branchWork();
    write(root, "dirty.txt", "x");
    sh(root, "add", "dirty.txt");
    expect(() => ceremony(root, { env: stub(bare).env, shell: passing, now, wait: fast })).toThrow(
      /dirty-tree/,
    );
    expect(readRecord(root)).toBeUndefined();
    sh(root, "stash", "-q");
    const red: Shell = () => ({ status: 1, output: "red" });
    expect(() => ceremony(root, { env: stub(bare).env, shell: red, now, wait: fast })).toThrow(
      /gate-failed/,
    );
    sh(root, "stash", "pop", "-q");
    const head = sh(root, "rev-parse", "HEAD");
    expect(() => ceremony(root, { env: stub(bare).env, shell: passing, now, wait: fast })).toThrow(
      /dirty-tree/,
    );
    expect(sh(root, "rev-parse", "HEAD")).toBe(head);
  });

  it("refuses on main with no record, and a record from another branch", () => {
    const { root, bare } = branchWork();
    expect(() =>
      ceremony(root, { env: stub(bare).env, shell: passing, now, wait: fast, next: undefined }),
    ).not.toThrow();
    expect(() => ceremony(root, { shell: passing })).toThrow(/on-main/);
    const other = branchWork();
    const red: Shell = () => ({ status: 1, output: "red" });
    expect(() =>
      ceremony(other.root, { env: stub(other.bare).env, shell: red, now, wait: fast }),
    ).toThrow(/gate-failed/);
    sh(other.root, "switch", "-q", "-c", "feat/z");
    expect(() => ceremony(other.root, { shell: passing })).toThrow(/ceremony-state/);
  });
});
