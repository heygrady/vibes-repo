/** Local-only mode (`publish.remote: "none"`, no remote at all): branch, ceremony, finish. */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { hostname } from "node:os";
import { join } from "node:path";
import { planVersions } from "@heygrady/publish";
import { describe, expect, it } from "vite-plus/test";
import { openBranch } from "../../../src/features/branch/open.ts";
import { ceremony } from "../../../src/features/ceremony/ceremony.ts";
import { versionOrUndo } from "../../../src/features/ceremony/version-step.ts";
import { lockPath } from "../../../src/features/ceremony/lock.ts";
import { finish } from "../../../src/features/finish/finish.ts";
import { declareWorking } from "../../../src/features/working/working.ts";
import { status } from "../../../src/status.ts";
import { buildLocalRepo, commit, sh, stubGh, write } from "../../fixtures.ts";
import { now, passing } from "./work.ts";

const log = (root: string) => join(root, ".devnotes/log/2026-11-08.md");
const ALL = [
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
];

/** A local-only repo on feat/x (cut by `vibes-flow branch`) with a feature commit in `@d/a`. */
function onBranch(): string {
  const root = buildLocalRepo();
  openBranch(root, "feat/x", "make the thing", now);
  commit(root, "packages/a/x.ts", "x", "feat(a): add x");
  return root;
}

const branches = (root: string) => sh(root, "branch", "--format=%(refname:short)").split("\n");

describe("branch in a local-only repo", () => {
  it("cuts <type>/<slug> from local main with its BRANCH OPEN commit: no fetch, no push", () => {
    const root = buildLocalRepo();
    const main = sh(root, "rev-parse", "main");
    const r = openBranch(root, "feat/thing", "do the thing", now);
    expect(r).toMatchObject({ action: "opened", branch: "feat/thing", carried: 0 });
    expect(sh(root, "branch", "--show-current")).toBe("feat/thing");
    expect(sh(root, "rev-parse", "HEAD~1")).toBe(main);
    expect(sh(root, "log", "-1", "--format=%s")).toBe("docs(devnotes): open feat/thing");
    expect(sh(root, "remote")).toBe("");
    expect(status(root).blockers).toEqual([]);
  });
});

describe("ceremony in a local-only repo", () => {
  it("--through: gates, versions and tags, merges --no-ff into main, deletes the branch, cuts --next", () => {
    const root = onBranch();
    const gh = stubGh(undefined);
    const said: string[] = [];
    const r = ceremony(root, {
      env: gh.env,
      shell: passing,
      now,
      mode: "through",
      next: { name: "feat/y", what: "the next thing" },
      say: (l) => said.push(l),
    });
    expect(r.steps).toEqual(ALL);
    expect(r).toMatchObject({ branch: "feat/x", merged: true, next: "feat/y" });
    expect(r.pr).toBeUndefined();
    expect(gh.calls()).toEqual([]);
    expect(said).toContain("pr: no-op: local-only (no remote): no PR, the merge is local");
    // main moved only by the merge, which holds the version commit, its tag and the done line.
    expect(sh(root, "log", "-1", "--format=%s", "main")).toBe("Merge branch 'feat/x'");
    expect(sh(root, "rev-list", "--parents", "-n", "1", "main").split(" ")).toHaveLength(3);
    expect(sh(root, "tag", "--merged", "main")).toBe("a@0.2.0");
    expect(sh(root, "show", "main:.devnotes/log/2026-11-08.md")).toContain(
      "- RELEASE CEREMONY done: feat/x -> main (local merge). No feature branch open.",
    );
    expect(branches(root)).toEqual(["feat/y", "main"]);
    expect(sh(root, "branch", "--show-current")).toBe("feat/y");
    expect(sh(root, "log", "-1", "--format=%s")).toBe("docs(devnotes): open feat/y");
    expect(sh(root, "status", "--porcelain")).toBe("");
    expect(sh(root, "remote")).toBe("");
  });

  it("goes through by default, with no checkpoint", () => {
    const root = onBranch();
    const r = ceremony(root, { shell: passing, now });
    expect(r).toMatchObject({ checkpoint: false, merged: true });
    expect(sh(root, "branch", "--show-current")).toBe("main");
  });

  it("stops at the checkpoint when asked; --merge goes on from there", () => {
    const root = onBranch();
    const first = ceremony(root, { shell: passing, now, mode: "checkpoint" });
    expect(first).toMatchObject({ checkpoint: true, merged: false });
    expect(first.steps).toEqual(ALL.slice(0, 7));
    expect(sh(root, "branch", "--show-current")).toBe("feat/x");
    const second = ceremony(root, { shell: passing, now, mode: "merge" });
    expect(second.steps).toEqual(["finish", "release", "next"]);
    expect(sh(root, "branch", "--show-current")).toBe("main");
    expect(branches(root)).toEqual(["main"]);
  });

  it("starts over a declared package and leaves its uncommitted files where they were", () => {
    const root = onBranch();
    write(root, "packages/b/wip.ts", "wip");
    declareWorking(root, "packages/b", 120, "261204-x: holding wip", new Date());
    sh(root, "add", ".devnotes");
    sh(root, "commit", "-q", "-m", "docs(devnotes): working b");
    const r = ceremony(root, { shell: passing, now, mode: "through" });
    expect(r.merged).toBe(true);
    expect(sh(root, "branch", "--show-current")).toBe("main");
    expect(sh(root, "status", "--porcelain")).toBe("?? packages/b/wip.ts");
    expect(readFileSync(join(root, "packages/b/wip.ts"), "utf8")).toBe("wip");
  });

  it("refuses a declared package the version step would write, before anything is written", () => {
    const root = onBranch();
    write(root, "packages/a/package.json", `{ "name": "@d/a", "version": "0.1.0", "x": 1 }\n`);
    declareWorking(root, "packages/a", 120, "261204-x: holding a", new Date());
    sh(root, "add", ".devnotes");
    sh(root, "commit", "-q", "-m", "docs(devnotes): working a");
    const head = sh(root, "rev-parse", "HEAD");
    expect(() => ceremony(root, { shell: passing, now, mode: "through" })).toThrow(
      /dirty-tree[\s\S]*packages\/a\/package\.json/,
    );
    expect(sh(root, "rev-parse", "HEAD")).toBe(head);
  });
});

describe("the version step's undo", () => {
  it("puts back only what the step wrote: others' dirty files stay, staged or not", () => {
    const root = onBranch();
    commit(root, "packages/b/y.ts", "y", "feat(b): add y");
    // b's CHANGELOG.md is a folder: b's version fails after a's is committed and tagged.
    commit(root, "packages/b/CHANGELOG.md/keep.txt", "k", "chore: a folder in the way");
    write(root, "notes.txt", "someone's edit\n");
    write(root, "other.txt", "someone's new file\n");
    write(root, "staged.txt", "staged\n");
    sh(root, "add", "staged.txt");
    const head = sh(root, "rev-parse", "HEAD");
    const plan = planVersions(root);
    expect(plan.map((v) => v.pkg.name)).toEqual(["@d/a", "@d/b"]);
    expect(() => versionOrUndo(root, plan)).toThrow(/EISDIR[\s\S]*the version step was undone/);
    expect(sh(root, "rev-parse", "HEAD")).toBe(head);
    expect(sh(root, "tag", "--list")).toBe("");
    // `sh` trims, so the first line's leading space is gone: compare the paths and codes.
    const st = sh(root, "status", "--porcelain").split("\n");
    expect(st.map((l) => l.trim()).toSorted()).toEqual([
      "?? other.txt",
      "A  staged.txt",
      "M notes.txt",
    ]);
    expect(readFileSync(join(root, "notes.txt"), "utf8")).toBe("someone's edit\n");
    expect(existsSync(join(root, "packages/a/CHANGELOG.md"))).toBe(false);
  });
});

describe("finish in a local-only repo", () => {
  it("is refused while another process holds the ceremony lock", () => {
    const root = onBranch();
    const lock = { command: "ceremony", branch: "feat/x", pid: process.ppid, host: hostname() };
    writeFileSync(lockPath(root), JSON.stringify({ ...lock, started: now.toISOString() }));
    expect(() => finish(root, { now })).toThrow(/refused \(ceremony\): RELEASE CEREMONY feat\/x/);
    expect(sh(root, "branch", "--show-current")).toBe("feat/x");
  });

  it("merges --no-ff into main with the done line and deletes the branch", () => {
    const root = onBranch();
    const r = finish(root, { now });
    expect(r).toMatchObject({ branch: "feat/x", logFile: log(root) });
    expect(r.pr).toBeUndefined();
    expect(sh(root, "branch", "--show-current")).toBe("main");
    expect(r.mergeCommit).toBe(sh(root, "rev-parse", "HEAD"));
    expect(sh(root, "log", "-1", "--format=%s")).toBe("Merge branch 'feat/x'");
    expect(branches(root)).toEqual(["main"]);
    expect(readFileSync(log(root), "utf8")).toContain("RELEASE CEREMONY done: feat/x -> main");
    expect(sh(root, "status", "--porcelain")).toBe("");
  });
});
