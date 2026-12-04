import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vite-plus/test";
import { readEvents } from "../../../src/features/ceremony/log.ts";
import type { Shell } from "../../../src/features/ceremony/shell.ts";
import { planStreams } from "../../../src/features/commit/plan-output.ts";
import { applyPlan, type CommitPlan, makePlan } from "../../../src/features/commit/plan.ts";
import {
  declareWorking,
  doneWorking,
  liveWorking,
  parseDuration,
} from "../../../src/features/working/working.ts";
import { formatStatus, status } from "../../../src/status.ts";
import { sh, tempRepo, write } from "../../fixtures.ts";

beforeAll(() => {
  tempRepo.warm();
});

const now = new Date(2026, 11, 4, 14, 0);
const later = (minutes: number) => new Date(now.getTime() + minutes * 60_000);
const log = (root: string) => readFileSync(join(root, ".devnotes/log/2026-12-04.md"), "utf8");

/** Two workspaces, committed; then a session's market-store work, held, and another's in b. */
function shared() {
  const { root, bare } = tempRepo();
  write(root, "packages/a/package.json", `{ "name": "@d/a", "version": "0.0.0" }\n`);
  write(root, "packages/b/package.json", `{ "name": "@d/b", "version": "0.0.0" }\n`);
  write(root, "packages/a/a.ts", "a");
  sh(root, "add", ".");
  sh(root, "commit", "-q", "-m", "chore: workspaces");
  sh(root, "push", "-q", "origin", "main");
  sh(root, "switch", "-q", "-c", "feat/x");
  write(root, "packages/a/a.ts", "waiting on a pin");
  write(root, "packages/a/package.json", `{ "name": "@d/a", "version": "0.0.0", "x": 1 }\n`);
  write(root, "yarn.lock", "# rides with packages/a\n");
  write(root, "packages/b/b.ts", "another session's, not declared");
  return { root, bare };
}

const messaged = (plan: CommitPlan): CommitPlan => ({
  ...plan,
  groups: plan.groups.map((g) => ({ ...g, message: `feat(${g.scope}): change ${g.scope}` })),
});

describe("vibes-flow working: a declared package", () => {
  it("writes a WORKING line that status shows beside the package's dirty files", () => {
    const { root } = shared();
    const line = declareWorking(root, "packages/a/", 150, "261204-store: waiting on the pin", now);
    expect(line).toBe("- WORKING: packages/a until 16:30: 261204-store: waiting on the pin");
    expect(log(root)).toContain(line);
    // Read at a pinned clock: the runner's own clock (CI is UTC) may be past 16:30 already.
    const r = status(root, { now: later(60) });
    expect(r.working).toEqual([
      { pkg: "packages/a", until: "2026-12-04T16:30", note: "261204-store: waiting on the pin" },
    ]);
    // b's file and the log count as dirty for the next step; a's three are someone's on purpose.
    expect(r.dirty).toBe(2);
    const lines = formatStatus(r, later(60));
    expect(lines).toContain(
      "dirty: packages/a: packages/a/a.ts, packages/a/package.json, yarn.lock (working: packages/a until 16:30 (261204-store: waiting on the pin))",
    );
    expect(lines.find((l) => l.startsWith("tree:"))).toBe(
      "tree: 2 dirty (and 3 in declared packages), 0 unpushed",
    );
  });

  it("is left out of a whole-tree plan, lockfile and all, and not reported as left over", () => {
    const { root } = shared();
    declareWorking(root, "packages/a", 60, "store pin", new Date());
    const plan = makePlan(root, { gates: false });
    expect(plan.groups.map((g) => g.id)).toEqual(["packages/b", "devnotes"]);
    expect(plan.working).toEqual(["packages/a"]);
    expect(planStreams(plan).stderr).toContain(
      "working: left out packages/a (declared with vibes-flow working; status says who)",
    );
    const r = applyPlan(root, messaged(plan), { push: false });
    expect(r.leftover).toEqual([]);
    expect(sh(root, "status", "--porcelain", "-uall")).toBe(
      ["M packages/a/a.ts", " M packages/a/package.json", "?? yarn.lock"].join("\n"),
    );
  });

  it("does not keep a scoped pass from committing the package it names", () => {
    const { root } = shared();
    declareWorking(root, "packages/a", 60, "store pin", new Date());
    const plan = makePlan(root, { gates: false, paths: ["packages/a"] });
    expect(plan.groups.map((g) => g.id)).toEqual(["packages/a"]);
    expect(plan.working).toBeUndefined();
  });

  it("ends with --done, lapses at its time, and a rerun renews it", () => {
    const { root } = shared();
    declareWorking(root, "packages/a", 30, "first", now);
    expect(liveWorking(root, later(29)).map((w) => w.pkg)).toEqual(["packages/a"]);
    expect(liveWorking(root, later(30))).toEqual([]);
    declareWorking(root, "packages/a", 60 * 24, "renewed over midnight", later(20));
    expect(log(root)).toContain(
      "- WORKING: packages/a until 2026-12-05 14:20: renewed over midnight",
    );
    expect(liveWorking(root, later(60 * 23))[0]?.note).toBe("renewed over midnight");
    expect(doneWorking(root, "packages/a", later(21))).toBe("- WORKING done: packages/a");
    expect(liveWorking(root, later(22))).toEqual([]);
    expect(readEvents(root).map((e) => e.kind)).toEqual(["working", "working", "working-done"]);
    expect(() => doneWorking(root, "packages/a", later(23))).toThrow(/no WORKING line is open/);
  });

  it("takes a workspace folder or a skill, never repo, devnotes or a folder that is not one", () => {
    const { root } = shared();
    write(root, "skills/work-loop/SKILL.md", "# skill");
    expect(declareWorking(root, "skills/work-loop", 60, "policy", now)).toMatch(
      /^- WORKING: skills\/work-loop until/,
    );
    for (const name of ["repo", ".devnotes", "packages", "packages/a/src", "packages/zz"])
      expect(() => declareWorking(root, name, 60, "x", now)).toThrow(/not a package/);
    expect(() => declareWorking(root, "packages/a", 60, " ", now)).toThrow(/who and why/);
  });

  it("reads durations as minutes, hours and days", () => {
    expect(parseDuration("45m")).toBe(45);
    expect(parseDuration("2h")).toBe(120);
    expect(parseDuration("1h30m")).toBe(90);
    expect(parseDuration("1d")).toBe(1440);
    for (const bad of ["", "2", "soon", "0m", "-1h"]) expect(parseDuration(bad)).toBeUndefined();
  });
});

describe("a scoped pass in a busy tree", () => {
  it("formats only its own paths, with the hook's formatters, never yarn fmt", () => {
    const { root } = shared();
    write(
      root,
      "vibes-hooks.json",
      JSON.stringify({ format: [{ pattern: "\\.ts$", command: ["fmt-ts", "-q"] }] }),
    );
    const calls: string[] = [];
    const shell: Shell = (_root, cmd, args) => {
      calls.push([cmd, ...args].join(" "));
      return { status: 0, output: "" };
    };
    const plan = makePlan(root, { shell, paths: ["packages/b"] });
    expect(calls[0]).toBe("fmt-ts -q packages/b/b.ts");
    expect(calls).not.toContain("yarn fmt");
    expect(plan.gates.map((g) => g.command)).toEqual([
      "fmt-ts -q (1 in scope)",
      "yarn check",
      "yarn test",
    ]);
  });

  it("reports gate failures outside its paths apart from those inside them", () => {
    const { root } = shared();
    const red: Shell = (_root, _cmd, args) =>
      args[0] === "check"
        ? { status: 1, output: "packages/a/a.ts:1:1 error no-pin\nFound 1 error" }
        : args[0] === "test"
          ? { status: 1, output: "FAIL packages/b/b.ts > b\nFAIL packages/a/a.ts > a" }
          : { status: 0, output: "" };
    const plan = makePlan(root, { shell: red, paths: ["packages/b"] });
    const check = plan.gates.find((g) => g.command === "yarn check")!;
    const test = plan.gates.find((g) => g.command === "yarn test")!;
    expect(check).toMatchObject({ ok: false, outside: ["packages/a/a.ts"] });
    expect(check.inside).toBeUndefined();
    expect(test).toMatchObject({ inside: ["packages/b/b.ts"], outside: ["packages/a/a.ts"] });
    expect(planStreams(plan).stderr).toEqual(
      expect.arrayContaining([
        "yarn check: red only outside the scope (packages/a/a.ts): another session's, not this pass's",
        "yarn test: red inside the scope (packages/b/b.ts); also outside it (packages/a/a.ts)",
      ]),
    );
  });
});
