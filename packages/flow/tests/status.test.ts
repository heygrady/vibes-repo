import { beforeAll, describe, expect, it } from "vite-plus/test";
import { formatStatus, status } from "../src/status.ts";
import { commit, sh, stubGh, tempRepo, write } from "./fixtures.ts";

beforeAll(() => {
  tempRepo.warm();
});

const ok = { status: "COMPLETED", conclusion: "SUCCESS" };

/** A repo on a feature branch pushed to its bare remote, with today's log in place. */
function onBranch(log = "") {
  const { root, bare } = tempRepo();
  sh(root, "switch", "-q", "-c", "feat/x");
  write(root, ".devnotes/log/2026-11-08.md", `# 2026-11-08\n\n${log}`);
  sh(root, "add", ".");
  sh(root, "commit", "-q", "-m", "docs: log");
  sh(root, "push", "-q", "-u", "origin", "feat/x");
  return { root, bare };
}

describe("status", () => {
  it("on main: refuses by rule and asks no gh question", () => {
    const { root } = tempRepo();
    const gh = stubGh(undefined);
    const r = status(root, { env: gh.env });
    expect(r).toMatchObject({ branch: "main", dirty: 0, unpushed: 0, pr: { state: "none" } });
    expect(r.blockers.map((b) => b.id)).toEqual(["on-main"]);
    expect(gh.calls()).toEqual([]);
  });

  it("counts dirty files and unpushed commits against the bare remote", () => {
    const { root } = onBranch();
    commit(root, "a.txt", "a", "feat: a");
    write(root, "b.txt", "b");
    write(root, "c.txt", "c");
    const r = status(root, { env: stubGh(undefined).env });
    expect(r).toMatchObject({ branch: "feat/x", upstream: true, dirty: 2, unpushed: 1 });
    expect(r.pr.state).toBe("none");
    expect(r.next).toContain("2 dirty");
  });

  it("reads open lines and holds from the log and says green with no holds", () => {
    const { root } = onBranch("- BRANCH OPEN: feat/x, a thing, 09:00; agents commit here.\n");
    const gh = stubGh({
      state: "OPEN",
      number: 5,
      url: "https://x/pull/5",
      mergeable: "MERGEABLE",
      statusCheckRollup: [ok],
    });
    const r = status(root, { env: gh.env });
    expect(r.openBranches.map((e) => e.text)).toEqual(["feat/x"]);
    expect(r.pr).toMatchObject({ state: "open-green", number: 5 });
    expect(r.blockers).toEqual([]);
    expect(r.next).toBe("green, no holds: run `vibes-flow ceremony`");
    expect(formatStatus(r).join("\n")).toContain("BRANCH OPEN feat/x");
  });

  it("an open hold blocks a green PR", () => {
    const { root } = onBranch("- HOLD: release warning, 09:30\n");
    const gh = stubGh({
      state: "OPEN",
      number: 5,
      mergeable: "MERGEABLE",
      statusCheckRollup: [ok],
    });
    const r = status(root, { env: gh.env });
    expect(r.holds.map((h) => h.text)).toEqual(["release warning"]);
    expect(r.blockers.map((b) => b.id)).toEqual(["hold"]);
    expect(r.next).toContain("hold");
  });

  it("notices a previous merged PR on the same branch name when the branch has new commits", () => {
    const { root } = onBranch();
    // Main moves on without the new commit, as after a merge of the first round of work.
    commit(root, "late.txt", "late", "feat: more work");
    const gh = stubGh({ state: "MERGED", number: 2, url: "u" });
    const r = status(root, { env: gh.env });
    expect(r.pr.state).toBe("merged");
    expect(r.reusedBranch).toBe(true);
    expect(formatStatus(r).join("\n")).toContain("previous PR");
  });

  it("reports a hot cross-repo link", () => {
    const { root } = onBranch();
    write(
      root,
      "package.json",
      JSON.stringify({
        name: "demo",
        private: true,
        dependencies: { "@other/lib": "portal:../lib" },
      }),
    );
    const r = status(root, { env: stubGh(undefined).env });
    expect(r.links.linked.map((l) => l.name)).toEqual(["@other/lib"]);
    expect(r.blockers.map((b) => b.id)).toContain("links");
  });

  it("keeps the report to JSON-safe data", () => {
    const { root } = onBranch();
    const r = status(root, { env: stubGh(undefined).env });
    expect(JSON.parse(JSON.stringify(r))).toMatchObject({
      branch: "feat/x",
      pr: { state: "none" },
    });
  });

  it("reports a BRANCH OPEN whose branch is gone from origin with a merged PR as stale", () => {
    const { root, bare } = onBranch(
      "- BRANCH OPEN: feat/x, a thing, 09:00; agents commit here.\n- BRANCH OPEN: feat/gone, old, 09:00; agents commit here.\n- BRANCH OPEN: feat/local-only, never pushed, 09:00; agents commit here.\n",
    );
    void bare;
    sh(root, "branch", "feat/gone");
    sh(root, "push", "-q", "origin", "feat/gone");
    sh(root, "push", "-q", "origin", "--delete", "feat/gone");
    sh(root, "fetch", "-q", "--prune", "origin");
    const gh = stubGh(undefined, { merged: [{ number: 8 }] });
    const r = status(root, { env: gh.env });
    expect(r.stale.map((s) => [s.branch, s.pr, s.fix])).toEqual([
      ["feat/gone", 8, "vibes-flow log close feat/gone"],
      ["feat/local-only", 8, "vibes-flow log close feat/local-only"],
    ]);
    expect(formatStatus(r).join("\n")).toContain("stale: feat/gone merged as PR #8");
    // The current branch is never stale, and no merged PR means not stale.
    expect(status(root, { env: stubGh(undefined).env }).stale).toEqual([]);
  });
});
