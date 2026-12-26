import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vite-plus/test";
import { ceremony } from "../../../src/features/ceremony/ceremony.ts";
import { gitDirFile, readRecord, writeRecord } from "../../../src/features/ceremony/resume.ts";
import { type Shell, tail } from "../../../src/features/ceremony/shell.ts";
import { commit, sh, stubGh, write } from "../../fixtures.ts";
import { countGit } from "../../spawns.ts";
import {
  branchWork,
  fast,
  green,
  logFile,
  merging,
  now,
  passing,
  released,
  stub,
  withPending,
} from "./work.ts";

const pushes = (calls: readonly string[]) =>
  calls.filter((c) => /^push\b/.test(c) && !c.includes("--delete"));

// Real git, many times: seconds alone, and the limit is only for a hang, so a busy Mac passes.
beforeAll(() => {
  branchWork.warm();
  withPending.warm();
  released.warm();
}, 60_000);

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
      mode: "checkpoint",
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
      mode: "checkpoint",
      say: (l) => said.push(l),
    });
    expect(said.find((l) => l.startsWith("version:"))).toContain("chore(version): a@0.2.0");
  });
});

describe("ceremony", () => {
  it("runs every step to a merged PR, a clean-up everywhere and a clean main holding the done line", () => {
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
    // Through by default: no checkpoint, no stop before the merge.
    expect(r).toMatchObject({ checkpoint: false, merged: true });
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
    // The done line came in with the PR: main is clean and its committed log has the line.
    expect(sh(root, "status", "--porcelain")).toBe("");
    expect(sh(root, "rev-parse", "HEAD")).toBe(sh(bare, "rev-parse", "main"));
    // Committed by the pr step before its push, when the PR had no number yet (ADR 0004).
    expect(sh(root, "show", "HEAD:.devnotes/log/2026-11-08.md")).toContain(
      "- RELEASE CEREMONY done: feat/x -> main (by PR). No feature branch open.",
    );
    // One CI run: the head the PR opened on is the done commit, and it is the head that merged.
    const merged = sh(root, "rev-parse", "HEAD^{/Merge pull request #21}^2");
    expect(gh.createdHead()).toBe(merged);
    expect(sh(root, "log", "-1", "--format=%s", merged)).toBe(
      "docs(devnotes): mark the feat/x release ceremony done",
    );
    expect(sh(root, "log", "--format=%s", "main")).toContain(
      "docs(devnotes): mark the feat/x release ceremony done",
    );
    expect(said.join("\n")).toContain("main is clean");
    expect(gh.calls().join("\n")).not.toContain("--admin");
  });

  it("with --next: cuts the next branch, makes its BRANCH OPEN the first commit and pushes", () => {
    // Merged and released, with --next given to the first run (kept in the record, not passed here).
    const { root, bare } = released();
    const r = ceremony(root, {
      env: merging(bare).env,
      shell: passing,
      now,
      wait: fast,
      mode: "merge",
    });
    expect(r).toMatchObject({ steps: ["next"], next: "feat/y" });
    expect(sh(root, "branch", "--show-current")).toBe("feat/y");
    expect(sh(root, "status", "--porcelain")).toBe("");
    expect(sh(root, "log", "-1", "--format=%s")).toBe("docs(devnotes): open feat/y");
    expect(sh(root, "rev-parse", "HEAD")).toBe(sh(bare, "rev-parse", "feat/y"));
    const log = readFileSync(logFile(root), "utf8");
    expect(log).toContain("RELEASE CEREMONY done: feat/x -> main");
    expect(log).toContain("BRANCH OPEN: feat/y, the next thing, 16:00");
  });

  it("stops at a failing gate with the record in place and resumes at that step", () => {
    const { root, bare } = branchWork();
    const gh = stub(bare);
    let broken = true;
    const warn = "(node:7) ExperimentalWarning: SQLite is an experimental feature";
    const shell: Shell = (_r, _c, args) =>
      broken && args[0] === "test"
        ? { status: 1, output: `x.test.ts > y FAILED\n1 failed\n${warn}\n${warn}` }
        : { status: 0, output: "" };
    expect(() => ceremony(root, { env: gh.env, shell, now, wait: fast })).toThrow(
      /gate-failed[\s\S]*vibes-flow-gate\.log[\s\S]*1 failed/,
    );
    // The whole output is in the log; the quote ends at the failure, not at Node's warnings.
    expect(readFileSync(gitDirFile(root, "vibes-flow-gate.log"), "utf8")).toContain("y FAILED");
    expect(tail(`a\n1 failed\n${warn}\n(Use \`node --trace-warnings ...\` to show where)`)).toBe(
      "a\n1 failed",
    );
    // Nothing is versioned or tagged before the gate, so a resume's re-pin lands in the tags.
    expect(readRecord(root)?.done).toEqual(["announce", "clean", "pin"]);
    expect(gh.calls().filter((c) => c.startsWith("pr create"))).toEqual([]);
    broken = false;
    const r = ceremony(root, { env: gh.env, shell, now, wait: fast, mode: "checkpoint" });
    expect(r.steps).toEqual(["gate", "version", "pr", "wait"]);
    expect(readFileSync(logFile(root), "utf8").match(/RELEASE CEREMONY: feat\/x/g)).toHaveLength(1);
  });

  it("red CI at the wait keeps the done line; a fix is pushed once at the resume, and the merge writes no second line", () => {
    const { root, bare } = branchWork();
    const base = sh(root, "rev-parse", "main");
    const redPr = {
      ...green,
      statusCheckRollup: [
        { status: "COMPLETED", conclusion: "FAILURE", detailsUrl: "https://ci/1" },
      ],
    };
    const run = (env: NodeJS.ProcessEnv, mode: "checkpoint" | "merge") =>
      countGit(() => ceremony(root, { env, shell: passing, now, wait: fast, mode }));
    expect(() => run(stub(bare, { created: redPr }).env, "checkpoint")).toThrow(
      /red-ci[\s\S]*the done commit stays on feat\/x/,
    );
    expect(readRecord(root)?.done).toContain("pr");
    commit(root, "a.txt", "fixed", "fix(a): the red check");
    const fix = sh(root, "rev-parse", "HEAD");
    const env = merging(bare).env;
    const stopped = run(env, "checkpoint");
    expect(stopped.result).toMatchObject({ checkpoint: true, steps: ["wait"] });
    expect(pushes(stopped.calls)).toEqual(["push -q origin feat/x"]);
    expect(sh(bare, "rev-parse", "feat/x")).toBe(fix);
    const merged = run(env, "merge");
    expect(merged.result.merged).toBe(true);
    expect(pushes(merged.calls)).toEqual([]);
    const tip = sh(root, "rev-parse", "HEAD^{/Merge pull request #21}^2");
    expect(tip).toBe(fix);
    const subjects = sh(root, "log", "--format=%s", `${base}..${tip}`);
    expect(subjects.match(/release ceremony done/g)).toHaveLength(1);
    expect(subjects).not.toMatch(/revert/);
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
    // Where a finished ceremony leaves the tree: main, no record.
    const { root } = branchWork();
    sh(root, "switch", "-q", "main");
    expect(() => ceremony(root, { shell: passing })).toThrow(/on-main/);
    const other = branchWork();
    const red: Shell = () => ({ status: 1, output: "red" });
    expect(() =>
      ceremony(other.root, { env: stub(other.bare).env, shell: red, now, wait: fast }),
    ).toThrow(/gate-failed/);
    sh(other.root, "switch", "-q", "-c", "feat/z");
    expect(() => ceremony(other.root, { shell: passing })).toThrow(/ceremony-state/);
  });

  it("clears a record whose PR merged and whose branch is gone, and only then", () => {
    const { root } = branchWork();
    sh(root, "switch", "-q", "-c", "feat/z");
    sh(root, "push", "-q", "-u", "origin", "feat/z");
    writeRecord(root, { branch: "feat/x", done: ["announce", "pr"], pinned: [], pr: 21 });
    const red: Shell = () => ({ status: 1, output: "red" });
    const said: string[] = [];
    const run = (state: string) => () =>
      ceremony(root, {
        env: stubGh({ ...green, state }).env,
        shell: red,
        now,
        wait: fast,
        say: (l) => said.push(l),
      });
    expect(run("MERGED")).toThrow(/ceremony-state/); // feat/x is still here
    sh(root, "branch", "-q", "-D", "feat/x");
    expect(run("OPEN")).toThrow(/ceremony-state/);
    expect(readRecord(root)?.branch).toBe("feat/x");
    expect(run("MERGED")).toThrow(/gate-failed/); // a new ceremony, for feat/z
    expect(said).toContain("record: cleared the one left for feat/x; its PR #21 is merged");
    expect(readRecord(root)?.branch).not.toBe("feat/x");
  });
});

describe("tail of a red test run", () => {
  it("leads with the failing tests when the end is a duration table", () => {
    const out = [
      "FAILED tools/x/tests/test_refs.py::test_even_split - AssertionError",
      "============ slowest durations ============",
      ...Array.from({ length: 20 }, (_, i) => `0.${i}s call packages/z/tests/test_${i}.py::t`),
    ].join("\n");
    const quoted = tail(out);
    expect(quoted.split("\n")[0]).toBe("failing: tools/x/tests/test_refs.py::test_even_split");
    expect(quoted.split("\n")).toHaveLength(16);
  });
});
