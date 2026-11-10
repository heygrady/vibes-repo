import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";
import { main } from "../../../src/cli.ts";
import { armedNext, armPlan } from "../../../src/features/ceremony/auto-merge.ts";
import { ceremony } from "../../../src/features/ceremony/ceremony.ts";
import { progressLines, STEPS } from "../../../src/features/ceremony/progress.ts";
import { readRecord } from "../../../src/features/ceremony/resume.ts";
import { formatStatus, status } from "../../../src/status.ts";
import { sh } from "../../fixtures.ts";
import { branchWork, fast, green, logFile, now, passing, stub } from "./work.ts";

beforeAll(() => {
  branchWork.warm();
});

describe("the arm decision", () => {
  it("arms only when main requires a check and the repo has not opted out", () => {
    expect(armPlan({ optedOut: false, requiredChecks: ["check-test"] })).toEqual({ arm: true });
    expect(armPlan({ optedOut: true, requiredChecks: ["check-test"] })).toMatchObject({
      arm: false,
      why: "vibes.json publish.autoMerge is false",
    });
    // No required check: GitHub would merge a clean PR at once, before CI ran.
    expect(armPlan({ optedOut: false, requiredChecks: [] })).toMatchObject({
      why: expect.stringContaining("gh protect --apply"),
    });
    expect(
      armPlan({ optedOut: false, requiredChecks: undefined, rulesError: "HTTP 404" }),
    ).toMatchObject({ arm: false, why: "cannot read main's rules (HTTP 404)" });
  });

  it("reads an armed PR: merged lands, red refuses, open waits", () => {
    expect(armedNext({ state: "merged" })).toBe("land");
    expect(armedNext({ state: "open-red" })).toBe("red");
    expect(armedNext({ state: "open-pending" })).toBe("waiting");
    expect(armedNext({ state: "open-green" })).toBe("waiting");
    expect(armedNext({ state: "closed" })).toBe("closed");
    expect(armedNext({ state: "none", error: "gh not available" })).toBe("unknown");
  });

  it("shows the armed path, and the fallback with its reason", () => {
    const upToPr = STEPS.slice(0, STEPS.indexOf("pr") + 1);
    expect(progressLines([...upToPr, "arm"]).slice(6)).toEqual([
      "[x] arm",
      "--- GitHub merges on green (auto-merge); nobody merges by hand",
      "[ ] merge     <- next: GitHub merges on green; then yarn vibes-flow finish",
      "[ ] release",
      "[ ] next",
    ]);
    expect(progressLines(upToPr, "checkpoint", "manual", "auto-merge off").slice(6, 8)).toEqual([
      "--- auto-merge not armed: auto-merge off",
      "[ ] wait      <- next: yarn vibes-flow ceremony",
    ]);
  });
});

describe("the armed ceremony, through the gh stub", () => {
  it("arms, waits for GitHub, shows red with its URL, then lands, releases and clears", () => {
    const { root, bare } = branchWork();
    const gh = stub(bare, { required: ["check-test"] });
    const said: string[] = [];
    const first = ceremony(root, {
      env: gh.env,
      shell: passing,
      now,
      wait: fast,
      say: (l) => said.push(l),
    });
    expect(first).toMatchObject({ pr: 21, armed: true, merged: false, checkpoint: false });
    expect(first.steps).toEqual(["announce", "clean", "pin", "gate", "version", "pr", "arm"]);
    expect(gh.calls().filter((c) => c.startsWith("pr merge"))).toEqual([
      "pr merge 21 --auto --merge",
    ]);
    expect(said).toContain(
      "arm: auto-merge armed on PR #21; GitHub merges it when the checks pass",
    );
    expect(readRecord(root)).toMatchObject({ merge: "auto", pr: 21 });

    // Turned off on GitHub (a snag, by hand): a rerun arms it again.
    const stubDir = gh.env.GH_STUB_DIR!;
    writeFileSync(
      join(stubDir, "state.json"),
      JSON.stringify({ ...green, autoMergeRequest: null }),
    );
    expect(ceremony(root, { env: gh.env, shell: passing, now }).armed).toBe(true);
    expect(gh.calls().filter((c) => c.startsWith("pr merge"))).toHaveLength(2);

    // Red after arming: GitHub does not merge; status and the rerun name the failing check.
    const red = { status: "COMPLETED", conclusion: "FAILURE", detailsUrl: "https://ci/run/9" };
    writeFileSync(
      join(stubDir, "state.json"),
      JSON.stringify({ ...green, statusCheckRollup: [red] }),
    );
    expect(formatStatus(status(root, { env: gh.env }))).toContain("failing: https://ci/run/9");
    expect(() => ceremony(root, { env: gh.env, shell: passing, now })).toThrow(
      /red-ci[\s\S]*https:\/\/ci\/run\/9/,
    );
    writeFileSync(join(stubDir, "state.json"), JSON.stringify(green));
    expect(() => ceremony(root, { env: gh.env, now, requireMerged: true })).toThrow(/armed/);

    const merge = gh.githubMerges();
    expect(formatStatus(status(root, { env: gh.env })).join("\n")).toContain(
      `pr: merged #21 https://github.com/o/r/pull/21 (merged at ${merge.slice(0, 7)})`,
    );
    const done = ceremony(root, { env: gh.env, shell: passing, now, requireMerged: true });
    expect(done).toMatchObject({ merged: true, path: "auto", mergeCommit: merge });
    expect(done.steps).toEqual(["finish", "release", "next"]);
    expect(gh.calls().filter((c) => c.startsWith("pr merge"))).toEqual([
      "pr merge 21 --auto --merge",
      "pr merge 21 --auto --merge",
    ]);
    expect(sh(root, "branch", "--show-current")).toBe("main");
    expect(sh(root, "rev-parse", "HEAD")).toBe(merge);
    expect(sh(root, "branch", "--list", "feat/x")).toBe("");
    expect(readFileSync(logFile(root), "utf8")).toContain(
      `RELEASE CEREMONY done: feat/x -> main (PR #21, merge commit ${merge.slice(0, 7)})`,
    );
    expect(readRecord(root)).toBeUndefined();
  });

  it("falls back to the CI wait and the checkpoint when gh refuses, and says why", () => {
    const { root, bare } = branchWork();
    const refusal = "Auto merge is not allowed for this repository";
    const gh = stub(bare, { required: ["check-test"], autoRefuse: refusal });
    const said: string[] = [];
    const r = ceremony(root, {
      env: gh.env,
      shell: passing,
      now,
      wait: fast,
      say: (l) => said.push(l),
    });
    expect(r).toMatchObject({ checkpoint: true, armed: false });
    expect(r.steps).toEqual(["announce", "clean", "pin", "gate", "version", "pr", "wait"]);
    expect(said.join("\n")).toContain(`arm: not armed, gh refused auto-merge: ${refusal}`);
    expect(readRecord(root)).toMatchObject({
      merge: "manual",
      why: expect.stringContaining(refusal),
    });
  });

  it("finish refuses until GitHub merges; then branch lands it and opens the next", async () => {
    const { root, bare } = branchWork();
    const gh = stub(bare, { required: ["check-test"] });
    ceremony(root, { env: gh.env, shell: passing, now, wait: fast });
    const saved = {
      PATH: process.env.PATH,
      GH_STUB_DIR: process.env.GH_STUB_DIR,
      cwd: process.cwd(),
    };
    vi.spyOn(console, "log").mockImplementation(() => {});
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    Object.assign(process.env, { PATH: gh.env.PATH, GH_STUB_DIR: gh.env.GH_STUB_DIR });
    process.chdir(root);
    try {
      expect(await main(["finish"])).toBe(1);
      expect(err.mock.calls.flat().join("\n")).toContain("refused (armed)");
      gh.githubMerges();
      expect(await main(["branch", "feat/y", "the next thing"])).toBe(0);
    } finally {
      process.chdir(saved.cwd);
      Object.assign(process.env, { PATH: saved.PATH });
      if (saved.GH_STUB_DIR === undefined) delete process.env.GH_STUB_DIR;
    }
    expect(sh(root, "branch", "--show-current")).toBe("feat/y");
    expect(sh(root, "branch", "--list", "feat/x")).toBe("");
    // The command line writes to today's log (the real clock), not the test's.
    const dir = join(root, ".devnotes/log");
    const log = readdirSync(dir)
      .map((f) => readFileSync(join(dir, f), "utf8"))
      .join("\n");
    expect(log).toContain("RELEASE CEREMONY done: feat/x -> main (PR #21");
    expect(log).toContain("BRANCH OPEN: feat/y, the next thing");
    expect(readRecord(root)).toBeUndefined();
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});
