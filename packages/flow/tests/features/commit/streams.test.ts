import { describe, expect, it } from "vite-plus/test";
import "../../git-env.ts";
import type { CommitPlan } from "../../../src/features/commit/plan.ts";
import { groupPaths } from "../../../src/features/commit/groups.ts";
import { planStreams } from "../../../src/features/commit/plan-output.ts";

describe("plan output streams", () => {
  const plan: CommitPlan = {
    version: 1,
    head: "abc",
    gates: [],
    slow: ["a > b 1.2s"],
    groups: [],
  };

  it("puts the slow-test warning on stderr and only the plan JSON on stdout", () => {
    const { stdout, stderr } = planStreams(plan);
    expect(JSON.parse(stdout)).toEqual(plan);
    expect(stderr).toHaveLength(1);
    expect(stderr[0]).toMatch(/^warning: 1 test\(s\) over a second/);
  });

  it("has nothing on stderr when nothing warns", () => {
    expect(planStreams({ ...plan, slow: undefined }).stderr).toEqual([]);
  });
});

describe("groupPaths owners", () => {
  const dirs = ["packages/pkg-doctor", "packages/repo-doctor"];
  const listed = (groups: { paths: readonly string[] }[]) => groups.flatMap((g) => g.paths);

  it("lists a path once when a rename's old side is also its own change", () => {
    const groups = groupPaths(
      [
        {
          path: "packages/repo-doctor/src/finding.ts",
          from: "packages/pkg-doctor/src/finding.ts",
          status: "R ",
        },
        { path: "packages/pkg-doctor/src/finding.ts", status: "??" },
      ],
      dirs,
      false,
    );
    const all = listed(groups);
    expect(new Set(all).size).toBe(all.length);
  });

  it("gives a cross-package rename's old path to the folder it left", () => {
    const groups = groupPaths(
      [
        {
          path: "packages/repo-doctor/src/finding.ts",
          from: "packages/pkg-doctor/src/finding.ts",
          status: "R ",
        },
      ],
      dirs,
      false,
    );
    expect(groups.find((g) => g.id === "packages/pkg-doctor")?.paths).toEqual([
      "packages/pkg-doctor/src/finding.ts",
    ]);
    expect(groups.find((g) => g.id === "packages/repo-doctor")?.paths).toEqual([
      "packages/repo-doctor/src/finding.ts",
    ]);
  });

  it("puts a lockfile with the one workspace whose manifest changed beside it", () => {
    const groups = groupPaths(
      [
        { path: "packages/pkg-doctor/pyproject.toml", status: " M" },
        { path: "uv.lock", status: " M" },
        { path: "yarn.lock", status: " M" },
      ],
      dirs,
      false,
    );
    expect(groups.find((g) => g.id === "packages/pkg-doctor")?.paths).toEqual([
      "packages/pkg-doctor/pyproject.toml",
      "uv.lock",
    ]);
    // yarn.lock changed with no package.json: it stays at the root.
    expect(groups.find((g) => g.id === "repo")?.paths).toEqual(["yarn.lock"]);
  });

  it("keeps a lockfile in repo when several manifests, or the root's, changed", () => {
    const several = groupPaths(
      [
        { path: "packages/pkg-doctor/package.json", status: " M" },
        { path: "packages/repo-doctor/package.json", status: " M" },
        { path: "yarn.lock", status: " M" },
      ],
      dirs,
      false,
    );
    expect(several.find((g) => g.id === "repo")?.paths).toEqual(["yarn.lock"]);
    const root = groupPaths(
      [
        { path: "package.json", status: " M" },
        { path: "packages/pkg-doctor/package.json", status: " M" },
        { path: "yarn.lock", status: " M" },
      ],
      dirs,
      false,
    );
    expect(root.find((g) => g.id === "repo")?.paths).toEqual(["package.json", "yarn.lock"]);
  });

  it("marks a group that only deletes files, and starts it as refactor", () => {
    const groups = groupPaths(
      [
        { path: "packages/pkg-doctor/src/a.ts", status: " D" },
        { path: "packages/pkg-doctor/src/b.ts", status: "D " },
        { path: "packages/repo-doctor/src/c.ts", status: " M" },
      ],
      dirs,
      false,
    );
    expect(groups.find((g) => g.id === "packages/pkg-doctor")).toMatchObject({
      deletesOnly: true,
      type: "refactor",
    });
    expect(groups.find((g) => g.id === "packages/repo-doctor")?.deletesOnly).toBeUndefined();
  });

  it("lists a deleted path once, in the folder it was deleted from", () => {
    const groups = groupPaths(
      [{ path: "packages/pkg-doctor/src/finding.ts", status: " D" }],
      dirs,
      false,
    );
    expect(listed(groups)).toEqual(["packages/pkg-doctor/src/finding.ts"]);
  });
});
