import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import {
  applyPlan,
  makePlan,
  pushDecision,
  type CommitPlan,
} from "../../../src/features/commit/plan.ts";
import { messageProblems } from "../../../src/features/commit/messages.ts";
import type { Shell } from "../../../src/features/ceremony/shell.ts";
import { scopeOf } from "../../../src/features/commit/groups.ts";
import { commit, sh, tempRepo, write } from "../../fixtures.ts";

/** The plan with a message on every group, as the commit agent would write it. */
function messaged(plan: CommitPlan, prefix = "chore"): CommitPlan {
  return {
    ...plan,
    groups: plan.groups.map((g) => ({ ...g, message: `${prefix}(${g.scope}): change ${g.scope}` })),
  };
}

function workspace(root: string) {
  write(root, "packages/a/package.json", `{ "name": "@d/a", "version": "0.0.0" }\n`);
  write(root, "packages/b/package.json", `{ "name": "@d/b", "version": "0.0.0" }\n`);
  sh(root, "add", ".");
  sh(root, "commit", "-q", "-m", "chore: workspaces");
  sh(root, "push", "-q", "origin", "main");
}

describe("grouping", () => {
  it("names the group and scope of a path: workspace, devnotes, changeset, skill, root", () => {
    const dirs = ["packages/a", "tools/b"];
    expect(scopeOf("packages/a/src/x.ts", dirs)).toEqual({ id: "packages/a", scope: "a" });
    expect(scopeOf(".devnotes/log/x.md", dirs)).toEqual({ id: "devnotes", scope: "devnotes" });
    expect(scopeOf(".changeset/a.md", dirs).scope).toBe("a");
    expect(scopeOf(".changeset/README.md", dirs).id).toBe("repo");
    expect(scopeOf("skills/work-loop/SKILL.md", dirs)).toEqual({
      id: "skills/work-loop",
      scope: "work-loop",
    });
    expect(scopeOf("yarn.lock", dirs).id).toBe("repo");
  });

  it("plans by package with the gate results, red reported and not blocking", () => {
    const { root } = tempRepo();
    workspace(root);
    write(root, "packages/a/x.ts", "x");
    write(root, "packages/b/y.ts", "y");
    write(root, ".devnotes/log/d.md", "# d");
    write(root, "yarn.lock", "# l");
    const calls: string[] = [];
    const shell: Shell = (_r, _c, args) => {
      calls.push(args[0]!);
      return args[0] === "test" ? { status: 1, output: "boom" } : { status: 0, output: "" };
    };
    const plan = makePlan(root, { shell });
    expect(calls).toEqual(["fmt", "check", "test"]);
    expect(plan.gates.map((g) => [g.command, g.ok])).toEqual([
      ["yarn fmt", true],
      ["yarn check", true],
      ["yarn test", false],
    ]);
    expect(plan.gates[2]?.output).toBe("boom");
    expect(plan.groups.map((g) => [g.id, g.type, g.paths])).toEqual([
      ["packages/a", "feat", ["packages/a/x.ts"]],
      ["packages/b", "feat", ["packages/b/y.ts"]],
      ["devnotes", "docs", [".devnotes/log/d.md"]],
      ["repo", "chore", ["yarn.lock"]],
    ]);
  });
});

/** `vibes.json` with the github stage's push setting: `push: true`, or GitHub mode (`prs`). */
function vibesJson(publish: Record<string, unknown>) {
  return {
    kind: "library",
    visibility: "private",
    publish: { strategy: "tags", ...publish },
    environments: { local: {}, ci: {} },
  };
}

function optIn(root: string, publish: Record<string, unknown>) {
  commit(root, "vibes.json", JSON.stringify(vibesJson(publish)), "chore: vibes.json");
  sh(root, "push", "-q", "origin", "main");
}

describe("apply", () => {
  it("makes one commit per group, only those paths, and pushes HEAD when the repo pushes", () => {
    const { root, bare } = tempRepo();
    optIn(root, { push: true });
    workspace(root);
    write(root, "packages/a/x.ts", "x");
    write(root, "packages/b/y.ts", "y");
    sh(root, "add", "packages/b/y.ts"); // another agent's staged file stays out of group a's commit
    const plan = messaged(makePlan(root, { gates: false }), "feat");
    const r = applyPlan(root, plan);
    expect(r.committed.map((c) => c.group)).toEqual(["packages/a", "packages/b"]);
    expect(sh(root, "show", "--name-only", "--format=", "HEAD~1")).toBe("packages/a/x.ts");
    expect(sh(root, "status", "--porcelain")).toBe("");
    expect(sh(root, "rev-parse", "HEAD")).toBe(sh(bare, "rev-parse", "main"));
  });

  it("refuses a group with no message or a bad header and commits nothing", () => {
    const { root } = tempRepo();
    write(root, "a.txt", "a");
    const plan = makePlan(root, { gates: false });
    expect(() => applyPlan(root, plan)).toThrow(/plan-invalid.*repo: no message/);
    expect(
      messageProblems({ ...plan, groups: [{ ...plan.groups[0]!, message: "Fixed stuff" }] })[0],
    ).toContain("not a conventional header");
    expect(sh(root, "log", "-1", "--format=%s")).toBe("chore: init");
  });

  it("drops paths a hook or agent already committed, and leaves unplanned ones", () => {
    const { root } = tempRepo();
    write(root, "a.txt", "a");
    const plan = messaged(makePlan(root, { gates: false }));
    commit(root, "a.txt", "a", "feat: someone else got there first");
    write(root, "late.txt", "late");
    const r = applyPlan(root, plan, { push: false });
    expect(r).toMatchObject({
      committed: [],
      skipped: ["repo"],
      leftover: ["late.txt"],
      pushed: false,
    });
  });

  it("decides the push from vibes.json alone, naming the key that decided", () => {
    // pushDecision reads only vibes.json: a plain folder is enough, no git.
    const root = mkdtempSync(join(tmpdir(), "flow-push-"));
    for (const [publish, push, why] of [
      [undefined, false, "no vibes.json"],
      [{}, false, "vibes.json sets neither publish.push nor publish.prs"],
      [{ prs: true }, true, "vibes.json publish.prs (GitHub mode)"],
      [{ push: true }, true, "vibes.json publish.push"],
      [{ push: true, remote: "none" }, false, 'vibes.json publish.remote "none"'],
      [{ prs: true, push: false }, false, "vibes.json publish.push false"],
    ] as const) {
      rmSync(join(root, "vibes.json"), { force: true });
      if (publish) writeFileSync(join(root, "vibes.json"), JSON.stringify(vibesJson(publish)));
      expect({ publish, ...pushDecision(root) }).toEqual({ publish, push, why });
    }
    rmSync(root, { recursive: true, force: true });
  });

  it("pushes through git only when told: no vibes.json holds it, --push forces it, --no-push holds it", () => {
    // The opted-in push through git is the first apply test's; this one covers the flags.
    const { root, bare } = tempRepo();
    write(root, "a.txt", "a");
    const quiet = applyPlan(root, messaged(makePlan(root, { gates: false })));
    expect(quiet).toMatchObject({ pushed: false, pushWhy: "no vibes.json" });
    expect(sh(root, "rev-parse", "HEAD")).not.toBe(sh(bare, "rev-parse", "main"));
    write(root, "b.txt", "b");
    const forced = applyPlan(root, messaged(makePlan(root, { gates: false })), { push: true });
    expect(forced).toMatchObject({ pushed: true, pushWhy: "--push" });
    expect(sh(root, "rev-parse", "HEAD")).toBe(sh(bare, "rev-parse", "main"));
    write(root, "c.txt", "c");
    const held = applyPlan(root, messaged(makePlan(root, { gates: false })), { push: false });
    expect(held).toMatchObject({ pushed: false, pushWhy: "--no-push" });
  });

  it("says plainly when there is no remote to push to, after committing", () => {
    const { root } = tempRepo();
    sh(root, "remote", "remove", "origin");
    write(root, "a.txt", "a");
    expect(() =>
      applyPlan(root, messaged(makePlan(root, { gates: false })), { push: true }),
    ).toThrow(/no remote named origin/);
    expect(sh(root, "log", "-1", "--format=%s")).toBe("chore(repo): change repo");
  });
});

describe("git edge cases (from the old quick tools' tests)", () => {
  const applyAll = (root: string) =>
    applyPlan(root, messaged(makePlan(root, { gates: false })), { push: false });

  it("commits a rename by naming both paths", () => {
    const { root } = tempRepo();
    commit(root, "old.txt", "content that is long enough to be a rename", "feat: old");
    sh(root, "mv", "old.txt", "new.txt");
    applyAll(root);
    expect(sh(root, "status", "--porcelain")).toBe("");
    expect(sh(root, "show", "--name-status", "--format=", "-M", "HEAD")).toMatch(
      /^R\d+\told\.txt\tnew\.txt$/,
    );
  });

  it("commits a case-only rename", () => {
    const { root } = tempRepo();
    commit(root, "Readme.md", "hello", "docs: readme");
    sh(root, "mv", "Readme.md", "README.md");
    applyAll(root);
    expect(sh(root, "status", "--porcelain")).toBe("");
    expect(sh(root, "ls-files")).toContain("README.md");
    expect(sh(root, "ls-files")).not.toContain("Readme.md");
  });

  it("commits a file deleted and added back with other content", () => {
    const { root } = tempRepo();
    commit(root, "a.txt", "one", "feat: a");
    rmSync(join(root, "a.txt"));
    writeFileSync(join(root, "a.txt"), "two");
    applyAll(root);
    expect(sh(root, "show", "HEAD:a.txt")).toBe("two");
    expect(sh(root, "status", "--porcelain")).toBe("");
  });

  it("commits a deletion", () => {
    const { root } = tempRepo();
    commit(root, "gone.txt", "x", "feat: gone");
    rmSync(join(root, "gone.txt"));
    applyAll(root);
    expect(sh(root, "ls-files")).not.toContain("gone.txt");
  });

  it("commits a symlink as a link, not its target", () => {
    const { root } = tempRepo();
    write(root, "target.txt", "t");
    symlinkSync("target.txt", join(root, "link.txt"));
    applyAll(root);
    expect(sh(root, "ls-files", "-s", "link.txt")).toMatch(/^120000 /);
    expect(sh(root, "status", "--porcelain")).toBe("");
  });

  it("commits a mode change", () => {
    const { root } = tempRepo();
    commit(root, "run.sh", "#!/bin/sh\n", "feat: script");
    chmodSync(join(root, "run.sh"), 0o755);
    applyAll(root);
    expect(sh(root, "ls-files", "-s", "run.sh")).toMatch(/^100755 /);
  });

  it("commits a file in a new folder and one renamed across folders", () => {
    const { root } = tempRepo();
    commit(root, "a/x.txt", "long enough content for rename detection", "feat: x");
    mkdirSync(join(root, "b"));
    renameSync(join(root, "a/x.txt"), join(root, "b/x.txt"));
    write(root, "c/d/new.txt", "n");
    applyAll(root);
    expect(sh(root, "status", "--porcelain")).toBe("");
  });

  it("refuses in the middle of a merge, in plan and in apply", () => {
    const { root } = tempRepo();
    commit(root, "f.txt", "base", "feat: base");
    sh(root, "switch", "-q", "-c", "side");
    commit(root, "f.txt", "side", "feat: side");
    sh(root, "switch", "-q", "main");
    commit(root, "f.txt", "main", "feat: main");
    expect(() => sh(root, "merge", "side")).toThrow(/git merge/);
    expect(() => makePlan(root, { gates: false })).toThrow(/mid-merge.*merge is in progress/);
    const fake: CommitPlan = {
      version: 1,
      head: "",
      gates: [],
      groups: [
        {
          id: "repo",
          scope: "repo",
          type: "feat",
          stub: "feat(repo): ",
          paths: ["f.txt"],
          message: "feat(repo): x",
        },
      ],
    };
    expect(() => applyPlan(root, fake, { push: false })).toThrow(/mid-merge/);
  });
});
