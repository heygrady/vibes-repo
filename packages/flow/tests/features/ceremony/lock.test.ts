import { spawn, spawnSync } from "node:child_process";
import { existsSync, writeFileSync } from "node:fs";
import { hostname } from "node:os";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vite-plus/test";
import { openBranch } from "../../../src/features/branch/open.ts";
import { ceremony } from "../../../src/features/ceremony/ceremony.ts";
import { lockPath, readLock, withLock } from "../../../src/features/ceremony/lock.ts";
import type { Shell } from "../../../src/features/ceremony/shell.ts";
import { applyPlan, type CommitPlan, makePlan } from "../../../src/features/commit/plan.ts";
import { formatStatus, status } from "../../../src/status.ts";
import { sh, stubGh, write } from "../../fixtures.ts";
import { tempDir } from "../../temp.ts";
import { branchWork, fast, now, passing, stub } from "./work.ts";

beforeAll(() => {
  branchWork.warm();
});

const THE_REFUSAL =
  /refused \(ceremony\): RELEASE CEREMONY feat\/x since \d\d:\d\d; your changes are safe uncommitted/;

/** Write the tree's lock as another process holding it would (default: a live one, our parent). */
function hold(root: string, pid = process.ppid, branch = "feat/x"): void {
  const lock = { command: "ceremony", branch, pid, host: hostname(), started: now.toISOString() };
  writeFileSync(lockPath(root), JSON.stringify(lock));
}

/** A pid that was a process and is gone. */
const deadPid = (): number => spawnSync("true").pid!;

const messaged = (plan: CommitPlan): CommitPlan => ({
  ...plan,
  groups: plan.groups.map((g) => ({ ...g, message: `chore(${g.scope}): change ${g.scope}` })),
});

/** vibes.json in GitHub mode (push on), committed and pushed on feat/x. */
function githubMode(root: string): void {
  const vibes = {
    kind: "library",
    visibility: "private",
    publish: { strategy: "tags", remote: "origin", push: true, prs: true },
    environments: { local: {}, ci: {} },
  };
  write(root, "vibes.json", JSON.stringify(vibes));
  sh(root, "add", "vibes.json");
  sh(root, "commit", "-q", "-m", "chore: github mode");
  sh(root, "push", "-q", "origin", "feat/x");
}

describe("a commit pass during another process's ceremony", () => {
  it("is refused at plan and at apply, and the changes stay uncommitted", () => {
    const { root } = branchWork();
    write(root, "b.txt", "b");
    const plan = messaged(makePlan(root, { gates: false }));
    hold(root);
    expect(() => makePlan(root, { gates: false })).toThrow(THE_REFUSAL);
    expect(() => applyPlan(root, plan, { push: false })).toThrow(THE_REFUSAL);
    expect(sh(root, "status", "--porcelain")).toBe("?? b.txt");
  });

  it("with wait: blocks until the lock is released, then plans on the branch the tree is on", () => {
    const { root } = branchWork();
    write(root, "b.txt", "b");
    // The ceremony: it cuts feat/next and releases the lock a moment later.
    const holder = spawn(
      "sh",
      ["-c", `sleep 0.3; git switch -q -c feat/next; rm "${lockPath(root)}"`],
      { cwd: root },
    );
    hold(root, holder.pid!);
    const said: string[] = [];
    const plan = makePlan(root, {
      gates: false,
      wait: true,
      pollSeconds: 0.05,
      say: (l) => said.push(l),
    });
    expect(said).toEqual([expect.stringMatching(/^waiting: RELEASE CEREMONY feat\/x since/)]);
    expect(plan.branch).toBe("feat/next");
    applyPlan(root, messaged(plan), { push: false });
    expect(sh(root, "log", "-1", "--format=%s", "feat/next")).toBe("chore(repo): change repo");
  });

  it("is the ceremony's own when this process holds the lock", () => {
    const { root } = branchWork();
    write(root, "b.txt", "b");
    const r = withLock(root, "ceremony", "feat/x", () =>
      applyPlan(root, messaged(makePlan(root, { gates: false })), { push: false }),
    );
    expect(r.committed).toHaveLength(1);
    expect(readLock(root)).toBeUndefined();
  });

  it("refuses to apply a plan made on another branch (a plan from before the ceremony)", () => {
    const { root } = branchWork();
    write(root, "b.txt", "b");
    const plan = messaged(makePlan(root, { gates: false }));
    sh(root, "switch", "-q", "-c", "feat/y");
    expect(() => applyPlan(root, plan, { push: false })).toThrow(
      /plan-invalid.*planned on feat\/x, the tree is on feat\/y/,
    );
  });
});

describe("branch and ceremony during another process's ceremony", () => {
  it("refuses branch, and a second ceremony before it writes anything", () => {
    const { root, bare } = branchWork();
    hold(root);
    expect(() => openBranch(root, "feat/y", "another thing", now)).toThrow(/refused \(ceremony\)/);
    const head = sh(root, "rev-parse", "HEAD");
    expect(() => ceremony(root, { env: stub(bare).env, shell: passing, now, wait: fast })).toThrow(
      /refused \(ceremony\).*one ceremony or landing at a time/,
    );
    expect(sh(root, "rev-parse", "HEAD")).toBe(head);
  });

  it("the ceremony takes the lock while it runs and releases it when it stops", () => {
    const { root, bare } = branchWork();
    let seen: unknown;
    const shell: Shell = (_r, _c, args) => {
      seen ??= readLock(root);
      return args[0] === "test" ? { status: 1, output: "red" } : { status: 0, output: "" };
    };
    expect(() => ceremony(root, { env: stub(bare).env, shell, now, wait: fast })).toThrow(
      /gate-failed/,
    );
    expect(seen).toMatchObject({ command: "ceremony", branch: "feat/x", pid: process.pid });
    expect(readLock(root)).toBeUndefined();
  });

  it("blocks only its own worktree: a linked worktree on another branch commits", () => {
    const { root } = branchWork();
    sh(root, "branch", "feat/w", "main");
    const wt = join(tempDir("vibes-flow-wt-"), "wt");
    sh(root, "worktree", "add", "-q", wt, "feat/w");
    hold(root);
    write(wt, "w.txt", "w");
    expect(makePlan(wt, { gates: false }).groups).toHaveLength(1);
    expect(() => makePlan(root, { gates: false })).toThrow(/refused \(ceremony\)/);
  });
});

describe("a stale lock (its process gone)", () => {
  it("is reported by status and cleared by the next command that checks it", () => {
    const { root } = branchWork();
    hold(root, deadPid());
    const gh = stubGh(undefined);
    expect(formatStatus(status(root, { env: gh.env }))).toContainEqual(
      expect.stringMatching(/^lock: stale: RELEASE CEREMONY feat\/x since .* is gone\); the next/),
    );
    const said: string[] = [];
    makePlan(root, { gates: false, say: (l) => said.push(l) });
    expect(said).toEqual([
      expect.stringMatching(/^cleared a stale lock: RELEASE CEREMONY feat\/x/),
    ]);
    expect(existsSync(lockPath(root))).toBe(false);
    expect(status(root, { env: gh.env }).lock).toBeNull();
  });

  it("is replaced by a ceremony that starts", () => {
    const { root } = branchWork();
    hold(root, deadPid());
    expect(withLock(root, "ceremony", "feat/x", () => readLock(root)?.pid)).toBe(process.pid);
  });

  it("a live lock shows in status as running, with the wait in the next step", () => {
    const { root } = branchWork();
    hold(root);
    const r = status(root, { env: stubGh(undefined).env });
    expect(r.lock).toMatchObject({ stale: false, branch: "feat/x" });
    expect(r.next).toMatch(/RELEASE CEREMONY feat\/x since .* is running .*commit --plan --wait/);
  });
});

describe("the push backstop", () => {
  it("refuses to push to a branch whose PR is merged, before committing anything", () => {
    const { root } = branchWork();
    githubMode(root);
    write(root, "b.txt", "b");
    const gh = stubGh({ state: "MERGED", number: 21, mergeCommit: { oid: "abcdef1234" } });
    const plan = messaged(makePlan(root, { gates: false }));
    const head = sh(root, "rev-parse", "HEAD");
    expect(() => applyPlan(root, plan, { env: gh.env })).toThrow(
      /refused \(branch-gone\).*PR #21 for feat\/x is merged at abcdef1/,
    );
    expect(sh(root, "rev-parse", "HEAD")).toBe(head);
  });

  it("refuses to push to a branch whose remote branch is gone", () => {
    const { root } = branchWork();
    write(root, "b.txt", "b");
    sh(root, "push", "-q", "origin", "--delete", "feat/x");
    const plan = messaged(makePlan(root, { gates: false }));
    expect(() => applyPlan(root, plan, { push: true })).toThrow(
      /refused \(branch-gone\).*origin\/feat\/x no longer exists/,
    );
    expect(sh(root, "status", "--porcelain")).toBe("?? b.txt");
  });

  it("refuses a push to main in GitHub mode, and pushes an open PR's branch", () => {
    const { root, bare } = branchWork();
    githubMode(root);
    write(root, "b.txt", "b");
    const gh = stubGh({ state: "OPEN", number: 21 });
    applyPlan(root, messaged(makePlan(root, { gates: false })), { env: gh.env });
    expect(sh(bare, "rev-parse", "feat/x")).toBe(sh(root, "rev-parse", "HEAD"));
    sh(root, "switch", "-q", "main");
    sh(root, "merge", "-q", "feat/x");
    write(root, "c.txt", "c");
    expect(() =>
      applyPlan(root, messaged(makePlan(root, { gates: false })), { env: gh.env }),
    ).toThrow(/refused \(on-main\).*never pushes main/);
  });
});
