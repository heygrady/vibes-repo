import { beforeAll, describe, expect, it } from "vite-plus/test";
import { applyPlan, makePlan, type CommitPlan } from "../../../src/features/commit/plan.ts";
import { planStreams } from "../../../src/features/commit/plan-output.ts";
import { sh, tempRepo, write } from "../../fixtures.ts";

beforeAll(() => {
  tempRepo.warm();
});

const BODY = "a body long enough for git to see the rename, line one\n".repeat(8);

function messaged(plan: CommitPlan): CommitPlan {
  return {
    ...plan,
    groups: plan.groups.map((g) => ({ ...g, message: `refactor(${g.scope}): change ${g.scope}` })),
  };
}

/** Two workspaces with code in `tools/old`, and a third (`packages/new`) to move it into. */
function moveRepo() {
  const { root } = tempRepo();
  for (const dir of ["tools/old", "packages/new", "packages/other"])
    write(
      root,
      `${dir}/package.json`,
      `{ "name": "@d/${dir.split("/")[1]}", "version": "0.0.0" }\n`,
    );
  write(root, "tools/old/src/a.ts", BODY + "a");
  write(root, "tools/old/src/b.ts", BODY + "b");
  write(root, "packages/other/src/o.ts", "other");
  sh(root, "add", ".");
  sh(root, "commit", "-q", "-m", "chore: workspaces");
  return root;
}

describe("a move across packages", () => {
  it("lands as one group, scoped by the destination, with both sides of every rename", () => {
    const root = moveRepo();
    sh(root, "mv", "tools/old/src/a.ts", "packages/new/a.ts");
    write(root, "packages/other/src/o.ts", "other, edited"); // unrelated: its own group
    const plan = makePlan(root, { gates: false });
    expect(plan.groups.map((g) => [g.id, g.type, g.paths])).toEqual([
      ["packages/new", "refactor", ["packages/new/a.ts", "tools/old/src/a.ts"]],
      ["packages/other", "feat", ["packages/other/src/o.ts"]],
    ]);
    const done = applyPlan(root, messaged(plan), { push: false });
    expect(done.committed).toHaveLength(2);
    // git sees the rename in the one commit
    const first = sh(root, "log", "-2", "--format=%s", "--name-status", "-M");
    expect(first).toMatch(/R\d+\s+tools\/old\/src\/a\.ts\s+packages\/new\/a\.ts/);
  });

  it("takes a whole package move: the source stops being a workspace", () => {
    const root = moveRepo();
    sh(root, "mv", "tools/old", "packages/moved");
    const plan = makePlan(root, { gates: false });
    expect(plan.groups.map((g) => g.id)).toEqual(["packages/moved"]);
    expect(plan.groups[0]!.paths).toEqual(
      [
        "packages/moved/package.json",
        "packages/moved/src/a.ts",
        "packages/moved/src/b.ts",
        "tools/old/package.json",
        "tools/old/src/a.ts",
        "tools/old/src/b.ts",
      ].toSorted(),
    );
    applyPlan(root, messaged(plan), { push: false });
    expect(sh(root, "status", "--porcelain")).toBe("");
  });

  it("keeps a plain deletion with the folder it left", () => {
    const root = moveRepo();
    sh(root, "rm", "-q", "tools/old/src/b.ts");
    const plan = makePlan(root, { gates: false });
    expect(plan.groups.map((g) => [g.id, g.deletesOnly])).toEqual([["tools/old", true]]);
  });
});

describe("ignore rules", () => {
  it("lists a new file in a folder git would commit, and warns of a folder a rule hides", () => {
    const root = moveRepo();
    write(root, ".gitignore", "reference/\nnode_modules/\n");
    sh(root, "add", ".gitignore");
    sh(root, "commit", "-q", "-m", "chore: ignore");
    write(root, "packages/new/src/features/reference/r.ts", "hidden");
    write(root, "packages/new/src/features/shown/s.ts", "shown");
    write(root, "packages/new/src/node_modules/x/index.js", "cache");
    const plan = makePlan(root, { gates: false });
    expect(plan.groups.flatMap((g) => g.paths)).toEqual(["packages/new/src/features/shown/s.ts"]);
    expect(plan.ignored).toEqual([
      { path: "packages/new/src/features/reference/", rule: ".gitignore:1:reference/" },
    ]);
    expect(planStreams(plan).stderr.join("\n")).toMatch(/ignored.*features\/reference\//);
  });

  it("says nothing when no rule hides a folder under a workspace", () => {
    const root = moveRepo();
    write(root, "packages/new/src/x.ts", "x");
    expect(makePlan(root, { gates: false }).ignored).toBeUndefined();
  });
});
