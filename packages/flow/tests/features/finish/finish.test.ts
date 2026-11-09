import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { holdLine } from "../../../src/features/ceremony/log.ts";
import { hold, unhold, closeBranch } from "../../../src/features/ceremony/hold.ts";
import { finish } from "../../../src/features/finish/finish.ts";
import { commit, sh, stubGh, tempRepo, write } from "../../fixtures.ts";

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
function ready() {
  const { root, bare } = tempRepo();
  sh(root, "switch", "-q", "-c", "feat/x");
  commit(root, "a.txt", "a", "feat: a");
  sh(root, "push", "-q", "-u", "origin", "feat/x");
  return { root, bare };
}
const lsRemote = (root: string, b: string) => sh(root, "ls-remote", "--heads", "origin", b);

describe("finish", () => {
  it("merges with --merge, resyncs main, deletes the branch everywhere and writes done", () => {
    const { root, bare } = ready();
    const gh = stubGh(green, { merge: { branch: "feat/x", bare } });
    const said: string[] = [];
    const r = finish(root, { env: gh.env, now, say: (l) => said.push(l) });
    expect(r).toMatchObject({ branch: "feat/x", pr: 12 });
    expect(gh.calls().filter((c) => c.startsWith("pr merge"))).toEqual(["pr merge 12 --merge"]);
    expect(gh.calls().join("\n")).not.toContain("--admin");
    expect(sh(root, "branch", "--show-current")).toBe("main");
    expect(sh(root, "rev-parse", "HEAD")).toBe(r.mergeCommit);
    expect(sh(root, "branch", "--list", "feat/x")).toBe("");
    expect(lsRemote(root, "feat/x")).toBe("");
    expect(said).toHaveLength(4);
    expect(readFileSync(join(root, ".devnotes/log/2026-11-08.md"), "utf8")).toContain(
      `- RELEASE CEREMONY done: feat/x -> main (PR #12, merge commit ${r.mergeCommit.slice(0, 7)})`,
    );
  });

  /** Finish is refused by `rule`; returns the merges attempted (none) and whether the branch survived. */
  const refuse = (root: string, pr: object | undefined, rule: RegExp, gh = stubGh(pr)) => {
    expect(() => finish(root, { env: gh.env, now })).toThrow(rule);
    return [
      ...gh.calls().filter((c) => c.startsWith("pr merge")),
      ...(sh(root, "branch", "--list", "feat/x").includes("feat/x") ? [] : ["branch deleted"]),
    ];
  };

  it.each([
    [
      "red CI",
      { ...green, statusCheckRollup: [{ status: "COMPLETED", conclusion: "FAILURE" }] },
      /red-ci/,
    ],
    ["pending CI", { ...green, statusCheckRollup: [{ status: "QUEUED" }] }, /pending-ci/],
    ["a conflict", { ...green, mergeable: "CONFLICTING" }, /not-mergeable/],
    ["no PR", undefined, /no-pr/],
  ] as const)("refuses %s, merging nothing", (_what, pr, rule) => {
    const { root } = ready();
    expect(refuse(root, pr, rule)).toEqual([]);
  });

  it("refuses an open hold, a dirty tree, unpushed commits and a hot link", () => {
    const { root } = ready();
    write(root, ".devnotes/log/2026-11-08.md", `${holdLine("snag", "09:00")}\n`);
    sh(root, "add", ".");
    sh(root, "commit", "-q", "-m", "docs: hold");
    sh(root, "push", "-q", "origin", "feat/x");
    expect(refuse(root, green, /refused \(hold\)/)).toEqual([]);
    write(root, ".devnotes/log/2026-11-08.md", "");
    sh(root, "commit", "-q", "-a", "-m", "docs: clear");
    sh(root, "push", "-q", "origin", "feat/x");
    write(root, "dirty.txt", "d");
    expect(refuse(root, green, /dirty-tree/)).toEqual([]);
    sh(root, "add", ".");
    sh(root, "commit", "-q", "-m", "feat: d");
    expect(refuse(root, green, /unpushed/)).toEqual([]);
    sh(root, "push", "-q", "origin", "feat/x");
    write(
      root,
      "package.json",
      JSON.stringify({ name: "demo", dependencies: { "@o/lib": "portal:../lib" } }),
    );
    sh(root, "commit", "-q", "-a", "-m", "chore: link");
    sh(root, "push", "-q", "origin", "feat/x");
    expect(refuse(root, green, /links/)).toEqual([]);
  });

  it("refuses on main", () => {
    const { root } = tempRepo();
    expect(() => finish(root, { env: stubGh(undefined).env })).toThrow(/on-main/);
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
