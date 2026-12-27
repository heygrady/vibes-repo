import { realpathSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vite-plus/test";
import { applyPlan, type CommitPlan, makePlan } from "../../../src/features/commit/plan.ts";
import { inScope, scopeFrom } from "../../../src/features/commit/scope.ts";
import { sh, tempRepo, write } from "../../fixtures.ts";

beforeAll(() => {
  tempRepo.warm();
});

function messaged(plan: CommitPlan): CommitPlan {
  return {
    ...plan,
    groups: plan.groups.map((g) => ({ ...g, message: `feat(${g.scope}): change ${g.scope}` })),
  };
}

/** Two workspaces, committed, with a busy tree: a worker's paths and another agent's drafts. */
function busyTree() {
  const { root, bare } = tempRepo();
  write(root, "packages/a/package.json", `{ "name": "@d/a", "version": "0.0.0" }\n`);
  write(root, "packages/b/package.json", `{ "name": "@d/b", "version": "0.0.0" }\n`);
  write(root, "packages/b/old.ts", "old");
  sh(root, "add", ".");
  sh(root, "commit", "-q", "-m", "chore: workspaces");
  sh(root, "push", "-q", "origin", "main");
  write(root, "packages/a/worker.ts", "the worker's");
  write(root, "packages/b/worker.ts", "the worker's too");
  write(root, "packages/b/draft.ts", "another agent's draft, held on purpose");
  write(root, ".devnotes/log/today.md", "# the driver's log");
  sh(root, "add", "packages/b/draft.ts"); // staged by its agent: still not ours
  return { root, bare };
}

describe("scoped commit (--paths, --paths-from)", () => {
  it("plans and commits only the listed paths, leaving every other dirty file alone", () => {
    const { root } = busyTree();
    const plan = makePlan(root, {
      gates: false,
      paths: ["packages/a/worker.ts", "packages/b/worker.ts"],
    });
    expect(plan.scope).toEqual(["packages/a/worker.ts", "packages/b/worker.ts"]);
    expect(plan.groups.map((g) => [g.id, g.paths])).toEqual([
      ["packages/a", ["packages/a/worker.ts"]],
      ["packages/b", ["packages/b/worker.ts"]],
    ]);
    const r = applyPlan(root, messaged(plan), { push: false });
    expect(r.committed.map((c) => c.group)).toEqual(["packages/a", "packages/b"]);
    expect(r.leftover).toEqual([]); // the rest of the tree is outside the scope, not left over
    expect(sh(root, "show", "--name-only", "--format=", "HEAD")).toBe("packages/b/worker.ts");
    expect(sh(root, "status", "--porcelain", "-uall")).toBe(
      ["A  packages/b/draft.ts", "?? .devnotes/log/today.md"].join("\n"),
    );
  });

  it("takes a folder as everything under it, and either side of a rename", () => {
    const { root } = busyTree();
    sh(root, "mv", "packages/b/old.ts", "packages/b/renamed.ts");
    const plan = makePlan(root, { gates: false, paths: ["packages/a", "packages/b/old.ts"] });
    expect(plan.groups.map((g) => [g.id, g.paths])).toEqual([
      ["packages/a", ["packages/a/worker.ts"]],
      ["packages/b", ["packages/b/old.ts", "packages/b/renamed.ts"]],
    ]);
  });

  it("plans nothing when nothing listed is dirty", () => {
    const { root } = busyTree();
    expect(makePlan(root, { gates: false, paths: ["packages/a/clean.ts"] }).groups).toEqual([]);
    expect(makePlan(root, { gates: false, paths: [] }).groups).toEqual([]);
  });

  it("reads this repo's paths from a worker result, a JSON list or a plain list", () => {
    const { root } = busyTree();
    const real = realpathSync(root);
    const file = join(root, "..", "scope-input");
    writeFileSync(
      file,
      JSON.stringify({
        response: "done\n\ncommit: requested",
        changed_by_repo: {
          [real]: ["packages/a/worker.ts"],
          "/elsewhere/example-models": ["x.py"],
        },
      }),
    );
    expect(scopeFrom(root, file)).toEqual(["packages/a/worker.ts"]);
    writeFileSync(file, JSON.stringify({ changed_by_repo: { "/elsewhere": ["x.py"] } }));
    expect(scopeFrom(root, file)).toEqual([]); // the worker touched nothing here
    writeFileSync(file, JSON.stringify(["./packages/a/worker.ts", `${real}/packages/b`]));
    expect(scopeFrom(root, file)).toEqual(["packages/a/worker.ts", "packages/b"]);
    writeFileSync(file, "# the worker's paths\npackages/a/worker.ts\n\npackages/b/\n");
    expect(scopeFrom(root, file)).toEqual(["packages/a/worker.ts", "packages/b"]);
    writeFileSync(file, JSON.stringify({ response: "no changes field" }));
    expect(() => scopeFrom(root, file)).toThrow(/changed_by_repo/);
  });

  it("matches a path, a folder's contents, and nothing that merely shares a prefix", () => {
    const scope = ["packages/a", "x.ts"];
    expect(inScope(scope, "packages/a/src/y.ts")).toBe(true);
    expect(inScope(scope, "x.ts")).toBe(true);
    expect(inScope(scope, "packages/ab/y.ts")).toBe(false);
    expect(inScope(scope, "x.tsx")).toBe(false);
  });
});
