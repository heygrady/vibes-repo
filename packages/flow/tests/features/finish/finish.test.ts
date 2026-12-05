import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vite-plus/test";
import { hold, unhold, closeBranch } from "../../../src/features/ceremony/hold.ts";
import { finish } from "../../../src/features/finish/finish.ts";
import { commit, sh, stubGh, templated, tempRepo, write } from "../../fixtures.ts";

const ok = { status: "COMPLETED", conclusion: "SUCCESS" };
const green = {
  state: "OPEN",
  number: 12,
  url: "u",
  mergeable: "MERGEABLE",
  statusCheckRollup: [ok],
};
const now = new Date(2026, 10, 8, 15, 0);

/** feat/x pushed with a committed log; ready to merge unless a test spoils it. */
const ready = templated(() => {
  const { root, bare } = tempRepo();
  sh(root, "switch", "-q", "-c", "feat/x");
  commit(root, "a.txt", "a", "feat: a");
  sh(root, "push", "-q", "-u", "origin", "feat/x");
  return { root, bare };
});
const lsRemote = (root: string, b: string) => sh(root, "ls-remote", "--heads", "origin", b);

beforeAll(() => {
  tempRepo.warm();
  ready.warm();
});

describe("finish", () => {
  it("merges with --merge, resyncs main, deletes the branch everywhere and writes done", () => {
    const { root, bare } = ready();
    const gh = stubGh(green, { merge: { branch: "feat/x", bare } });
    const said: string[] = [];
    const r = finish(root, { settleSeconds: 0, env: gh.env, now, say: (l) => said.push(l) });
    expect(r).toMatchObject({ branch: "feat/x", pr: 12 });
    expect(gh.calls().filter((c) => c.startsWith("pr merge"))).toEqual(["pr merge 12 --merge"]);
    expect(gh.calls().join("\n")).not.toContain("--admin");
    expect(sh(root, "branch", "--show-current")).toBe("main");
    expect(sh(root, "rev-parse", "HEAD")).toBe(r.mergeCommit);
    expect(sh(root, "branch", "--list", "feat/x")).toBe("");
    expect(lsRemote(root, "feat/x")).toBe("");
    expect(said).toHaveLength(4);
    // The done line came in with the PR: main is clean, its committed log holds the line.
    expect(r.logFile).toBe(join(root, ".devnotes/log/2026-11-08.md"));
    expect(sh(root, "status", "--porcelain")).toBe("");
    expect(sh(root, "show", "HEAD:.devnotes/log/2026-11-08.md")).toContain(
      "- RELEASE CEREMONY done: feat/x -> main (PR #12). No feature branch open.",
    );
    expect(sh(root, "rev-parse", "HEAD^2")).toBe(
      sh(root, "rev-parse", "HEAD^{/mark the feat.x release ceremony done}"),
    );
  });

  it("under a required check, waits for the done commit's run before the merge", () => {
    const { root, bare } = ready();
    const gh = stubGh(green, { merge: { branch: "feat/x", bare }, required: { reads: 2 } });
    const wait = { pollSeconds: 0, polls: 5, emptyPolls: 0 };
    // The PR's run went green before finish (the ceremony's wait step): two looks at its head.
    for (let i = 0; i < 2; i++) execFileSync("gh", ["pr", "view", "feat/x"], { env: gh.env });
    finish(root, { settleSeconds: 0, wait, env: gh.env, now });
    expect(gh.calls().filter((c) => c.startsWith("pr merge"))).toEqual(["pr merge 12 --merge"]);
    expect(sh(root, "rev-parse", "HEAD^2")).toBe(gh.runs().at(-1));
  });

  it("reverts the done commit (pushed) when the merge fails, and a rerun lands it once", () => {
    const { root, bare } = ready();
    const head = sh(root, "rev-parse", "HEAD");
    expect(() => finish(root, { settleSeconds: 0, env: stubGh(green).env, now })).toThrow(
      /gh pr merge 12/,
    );
    expect(sh(root, "branch", "--show-current")).toBe("feat/x");
    expect(sh(root, "log", "--format=%s", `${head}..HEAD`).split("\n")).toEqual([
      "docs(devnotes): revert the feat/x release ceremony done line",
      "docs(devnotes): mark the feat/x release ceremony done",
    ]);
    expect(sh(root, "rev-parse", "HEAD")).toBe(sh(bare, "rev-parse", "feat/x"));
    expect(sh(root, "status", "--porcelain")).toBe("");
    // The day file was new with the done line, so the revert takes it away again.
    expect(existsSync(join(root, ".devnotes/log/2026-11-08.md"))).toBe(false);
    finish(root, {
      settleSeconds: 0,
      env: stubGh(green, { merge: { branch: "feat/x", bare } }).env,
      now,
    });
    expect(sh(root, "status", "--porcelain")).toBe("");
    const log = sh(root, "show", "HEAD:.devnotes/log/2026-11-08.md");
    expect(log.match(/RELEASE CEREMONY done: feat\/x/g)).toHaveLength(1);
  });

  it("from a linked worktree lands its own branch and leaves main to the main tree", () => {
    const { root, bare } = ready();
    sh(root, "switch", "-q", "main");
    const wt = join(mkdtempSync(join(tmpdir(), "vibes-flow-finish-wt-")), "wt");
    sh(root, "worktree", "add", "-q", wt, "feat/x");
    const gh = stubGh(green, { merge: { branch: "feat/x", bare } });
    const r = finish(wt, { settleSeconds: 0, env: gh.env, now });
    expect(r).toMatchObject({ branch: "feat/x", pr: 12 });
    // Detached at the merge, not a raw `git switch main` failure; the main tree keeps main.
    expect(sh(wt, "branch", "--show-current")).toBe("");
    expect(sh(wt, "rev-parse", "HEAD")).toBe(r.mergeCommit);
    expect(sh(root, "branch", "--show-current")).toBe("main");
    expect(sh(root, "branch", "--list", "feat/x")).toBe("");
    expect(lsRemote(root, "feat/x")).toBe("");
  });

  /** Finish is refused by `rule`; returns the merges attempted (none) and whether the branch survived. */
  const refuse = (root: string, pr: object | undefined, rule: RegExp, gh = stubGh(pr)) => {
    expect(() => finish(root, { settleSeconds: 0, env: gh.env, now })).toThrow(rule);
    return [
      ...gh.calls().filter((c) => c.startsWith("pr merge")),
      ...(sh(root, "branch", "--list", "feat/x").includes("feat/x") ? [] : ["branch deleted"]),
    ];
  };

  // The wiring of status's blockers into finish; each blocker is a pure test in pr.test.ts.
  it("refuses red CI, merging nothing", () => {
    const { root } = ready();
    const red = { ...green, statusCheckRollup: [{ status: "COMPLETED", conclusion: "FAILURE" }] };
    expect(refuse(root, red, /red-ci/)).toEqual([]);
  });

  it("refuses on main", () => {
    const { root } = tempRepo();
    expect(() => finish(root, { settleSeconds: 0, env: stubGh(undefined).env })).toThrow(/on-main/);
  });
});

describe("hold, unhold and log close", () => {
  it("writes the hold pair and refuses to clear what is not held", () => {
    const { root } = tempRepo();
    expect(hold(root, "red on linux", now)).toBe("- HOLD: red on linux, 15:00");
    expect(() => unhold(root, "something else", now)).toThrow(/no-hold/);
    expect(unhold(root, "Red on Linux", now)).toBe("- HOLD cleared: Red on Linux");
  });

  it("clears by an unambiguous start of the snag, and lists the open holds when it cannot", () => {
    const { root } = tempRepo();
    hold(root, "ceremony pin-failed: rig-core@0.3.0 lacks embed()", now);
    hold(root, "ceremony gate-failed on linux", now);
    expect(() => unhold(root, "ceremony", now)).toThrow(
      /no-hold[\s\S]*2 match: "ceremony pin-failed: rig-core@0\.3\.0 lacks embed\(\)"; "ceremony gate-failed on linux"/,
    );
    expect(() => unhold(root, "nothing like it", now)).toThrow(
      /open holds: "ceremony pin-failed[^"]*"; "ceremony gate-failed on linux"/,
    );
    expect(unhold(root, "Ceremony pin-failed", now)).toBe(
      "- HOLD cleared: ceremony pin-failed: rig-core@0.3.0 lacks embed()",
    );
    expect(() => unhold(root, "ceremony", now)).not.toThrow();
  });

  it("closes a stale BRANCH OPEN with a late done line, once", () => {
    const { root } = tempRepo();
    write(
      root,
      ".devnotes/log/2026-11-08.md",
      "- BRANCH OPEN: feat/old, x, 09:00; agents commit here.\n",
    );
    expect(closeBranch(root, "feat/old", now)).toContain(
      "RELEASE CEREMONY done: feat/old -> main (closed late",
    );
    expect(() => closeBranch(root, "feat/old", now)).toThrow(/no open/);
  });
});
