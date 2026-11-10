import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vite-plus/test";
import { ceremony } from "../../../src/features/ceremony/ceremony.ts";
import { readRecord } from "../../../src/features/ceremony/resume.ts";
import { landPr } from "../../../src/features/land/land-pr.ts";
import { readLandRecord, writeLandRecord } from "../../../src/features/land/record.ts";
import { commit, sh, stubGh, templated, write } from "../../fixtures.ts";
import { branchWork, fast, green, logFile, now, passing, withPending } from "../ceremony/work.ts";

const watch = { pollSeconds: 0, polls: 3, appearPolls: 0 };
const ok = (url: string, databaseId = 1) => ({
  databaseId,
  status: "completed",
  conclusion: "success",
  url,
  workflowName: "Release",
});
const VERSION = "chore/version-packages";
const versionPr = { number: 22, headRefName: VERSION, url: "https://github.com/o/r/pull/22" };

/** The version branch CI would push: one commit on main as it was (empty: the bumps are elsewhere). */
function versionBranch(root: string): void {
  const tree = sh(root, "rev-parse", "origin/main^{tree}");
  const c = sh(root, "commit-tree", tree, "-p", "origin/main", "-m", "chore(version): a@0.2.0");
  sh(root, "push", "-q", "origin", `${c}:refs/heads/${VERSION}`);
}

/** feat/x in a GitHub-mode repo with workflows (so the landing watches them), pushed. */
function buildGithubWork() {
  const w = branchWork();
  write(
    w.root,
    "vibes.json",
    JSON.stringify({
      kind: "workbench",
      visibility: "private",
      publish: { strategy: "tags", prs: true },
      environments: { local: {} },
    }),
  );
  write(w.root, ".github/workflows/ci.yml", "on: pull_request\n");
  write(w.root, ".github/workflows/release.yml", "on: push\n");
  sh(w.root, "add", ".");
  sh(w.root, "commit", "-q", "-m", "chore(repo): GitHub mode");
  sh(w.root, "push", "-q", "origin", "feat/x");
  versionBranch(w.root);
  return w;
}

const githubWork = templated(buildGithubWork);

/** The stub gh for a green PR #21 on feat/x, green runs, and version PR #22 open. */
const landing = (bare: string, more: object = {}) =>
  stubGh(green, {
    merge: { branch: "feat/x", bare },
    runs: [ok("https://github.com/o/r/actions/runs/1")],
    open: [versionPr],
    views: { 22: { state: "OPEN", number: 22, mergeable: "MERGEABLE", statusCheckRollup: [] } },
    branches: { 22: VERSION },
    ...more,
  });

const merges = (calls: string[]) => calls.filter((c) => c.startsWith("pr merge"));

beforeAll(() => {
  githubWork.warm();
  withPending.warm();
});

describe("vibes-flow land, through the stub gh", () => {
  it("waits for CI, merges, watches, merges the version PR, watches, then finishes clean", () => {
    const { root, bare } = githubWork();
    const gh = landing(bare);
    const said: string[] = [];
    const r = landPr(root, { env: gh.env, now, wait: fast, watch, say: (l) => said.push(l) });
    expect(r.steps).toEqual(["ci", "merge", "release", "version-pr", "publish", "finish"]);
    expect(r).toMatchObject({ branch: "feat/x", pr: 21, versionPr: 22 });
    expect(merges(gh.calls())).toEqual(["pr merge 21 --merge", "pr merge 22 --merge"]);
    expect(gh.calls().join("\n")).not.toMatch(/--admin|--auto/);
    expect(said).toContain("[x] ci: checks green on PR #21");
    expect(gh.calls()).toContain(
      `run list --workflow release.yml --commit ${r.mergeCommit} --json databaseId,status,conclusion,url,workflowName --limit 20`,
    );
    expect(said.find((l) => l.startsWith("[x] version PR"))).toMatch(/#22 merged at \w{7}/);
    // An up-to-date main holding both merges; the branch gone here and on origin.
    expect(sh(root, "branch", "--show-current")).toBe("main");
    expect(sh(root, "rev-parse", "HEAD")).toBe(sh(bare, "rev-parse", "main"));
    expect(sh(root, "log", "-1", "--format=%s")).toBe("Merge pull request #22");
    expect(sh(root, "branch", "--list", "feat/x")).toBe("");
    expect(sh(bare, "branch", "--list", "feat/x")).toBe("");
    expect(readFileSync(logFile(root), "utf8")).toMatch(
      /RELEASE CEREMONY done: feat\/x -> main \(PR #21, merge commit \w{7}; version PR #22\)/,
    );
    expect(readLandRecord(root)).toBeUndefined();
  });

  it("hands back on red CI with the failing URL, nothing merged", () => {
    const { root, bare } = githubWork();
    const red = {
      ...green,
      statusCheckRollup: [
        { status: "COMPLETED", conclusion: "FAILURE", detailsUrl: "https://ci/1" },
      ],
    };
    const gh = stubGh(red, { merge: { branch: "feat/x", bare } });
    expect(() => landPr(root, { env: gh.env, wait: fast, watch })).toThrow(
      /refused \(red-ci\)[\s\S]*https:\/\/ci\/1/,
    );
    expect(merges(gh.calls())).toEqual([]);
    expect(readLandRecord(root)).toMatchObject({ branch: "feat/x", pr: 21, done: [] });
  });

  it("hands back on a failed workflow, then resumes from main without merging again", () => {
    const { root, bare } = githubWork();
    const failed = { ...ok("https://github.com/o/r/actions/runs/7"), conclusion: "failure" };
    const gh = landing(bare, { runs: [failed] });
    expect(() => landPr(root, { env: gh.env, now, wait: fast, watch })).toThrow(
      /refused \(workflow-failed\)[\s\S]*release\.yml run on \w{7} ended failure: \S*actions\/runs\/7/,
    );
    expect(readLandRecord(root)?.done).toEqual(["ci", "merge"]);
    // The owner reruns the flaky run on GitHub, and (say) moves the tree to main by hand.
    gh.set("runs", [ok("https://github.com/o/r/actions/runs/7")]);
    sh(root, "switch", "-q", "main");
    const r = landPr(root, { env: gh.env, now, wait: fast, watch });
    expect(r.steps).toEqual(["release", "version-pr", "publish", "finish"]);
    expect(merges(gh.calls())).toEqual(["pr merge 21 --merge", "pr merge 22 --merge"]);
    expect(sh(root, "branch", "--list", "feat/x")).toBe("");
  });

  it("hands back when the release workflow never starts on the merge commit", () => {
    const { root, bare } = githubWork();
    const gh = landing(bare, { runs: [] });
    expect(() => landPr(root, { env: gh.env, now, wait: fast, watch })).toThrow(
      /refused \(ci-timeout\)[\s\S]*release\.yml workflow never started on \w{7}/,
    );
    expect(readLandRecord(root)?.done).toEqual(["ci", "merge"]);
    expect(merges(gh.calls())).toEqual(["pr merge 21 --merge"]);
  });

  it("takes a cancelled release run as superseded when a newer run on main succeeded", () => {
    const { root, bare } = githubWork();
    const cancelled = {
      ...ok("https://github.com/o/r/actions/runs/5", 5),
      conclusion: "cancelled",
    };
    const gh = landing(bare, {
      runs: [cancelled],
      mainRuns: [ok("https://github.com/o/r/actions/runs/6", 6), cancelled],
    });
    const said: string[] = [];
    landPr(root, { env: gh.env, now, wait: fast, watch, say: (l) => said.push(l) });
    expect(said.find((l) => l.startsWith("[x] release"))).toMatch(
      /superseded by https:\/\/github.com\/o\/r\/actions\/runs\/6/,
    );
    expect(merges(gh.calls())).toEqual(["pr merge 21 --merge", "pr merge 22 --merge"]);
  });

  it("with no version PR (nothing pending), finishes after the release run", () => {
    const { root, bare } = githubWork();
    const gh = landing(bare, { open: [] });
    const said: string[] = [];
    const r = landPr(root, { env: gh.env, now, wait: fast, watch, say: (l) => said.push(l) });
    expect(r.versionPr).toBeUndefined();
    expect(said).toContain("[x] version PR: none open (nothing to version)");
    expect(merges(gh.calls())).toEqual(["pr merge 21 --merge"]);
    expect(sh(root, "branch", "--show-current")).toBe("main");
  });

  it("refuses to merge past an open hold", () => {
    const { root, bare } = githubWork();
    commit(
      root,
      ".devnotes/log/2026-11-08.md",
      `${readFileSync(logFile(root), "utf8")}- HOLD: flaky thing, 10:00\n`,
      "docs(devnotes): hold",
    );
    sh(root, "push", "-q", "origin", "feat/x");
    const gh = landing(bare);
    expect(() => landPr(root, { env: gh.env, wait: fast, watch })).toThrow(/refused \(hold\)/);
    expect(merges(gh.calls())).toEqual([]);
  });

  it("refuses a draft PR outright, before any wait or merge, and again on resume", () => {
    const { root, bare } = githubWork();
    const draft = stubGh({ ...green, isDraft: true }, { merge: { branch: "feat/x", bare } });
    expect(() => landPr(root, { env: draft.env, wait: fast, watch })).toThrow(
      /refused \(draft\)[\s\S]*PR #21 is a draft; drafts never merge/,
    );
    expect(merges(draft.calls())).toEqual([]);
    // Two looks (find the branch's PR, read it by number), no polling.
    expect(draft.calls().filter((c) => c.startsWith("pr view")).length).toBe(2);
    // A landing resumed past its CI wait still refuses a PR turned back into a draft.
    writeLandRecord(root, { branch: "feat/x", pr: 21, done: ["ci"] });
    expect(() => landPr(root, { env: draft.env, wait: fast, watch })).toThrow(/refused \(draft\)/);
    expect(merges(draft.calls())).toEqual([]);
  });

  it("from main with no landing open, lands an open version PR; with none, does nothing", () => {
    const { root, bare } = githubWork();
    sh(root, "switch", "-q", "main");
    const gh = landing(bare);
    const r = landPr(root, { env: gh.env, wait: fast, watch });
    expect(r.steps).toEqual(["version-pr", "publish", "finish"]);
    expect(merges(gh.calls())).toEqual(["pr merge 22 --merge"]);
    const none = landing(bare, { open: [] });
    expect(landPr(root, { env: none.env, wait: fast, watch }).steps).toEqual([]);
  });
});

describe("the ceremony in GitHub mode", () => {
  it("versions nothing on the branch and lands the PR in the same run", () => {
    const { root, bare } = withPending();
    write(
      root,
      "vibes.json",
      JSON.stringify({
        kind: "workbench",
        visibility: "private",
        publish: { strategy: "tags", prs: true },
        environments: { local: {} },
      }),
    );
    write(root, ".github/workflows/ci.yml", "on: pull_request\n");
    write(root, ".github/workflows/release.yml", "on: push\n");
    sh(root, "add", ".");
    sh(root, "commit", "-q", "-m", "chore(repo): GitHub mode");
    sh(root, "push", "-q", "origin", "feat/x");
    const gh = stubGh(undefined, {
      created: green,
      merge: { branch: "feat/x", bare },
      runs: [ok("https://github.com/o/r/actions/runs/1")],
    });
    const said: string[] = [];
    const r = ceremony(root, {
      env: gh.env,
      shell: passing,
      now,
      wait: fast,
      watch,
      say: (l) => said.push(l),
    });
    expect(r.steps).toEqual(["announce", "clean", "pin", "gate", "pr", "land", "next"]);
    expect(r).toMatchObject({ merged: true, pr: 21, landed: { steps: expect.any(Array) } });
    expect(sh(root, "log", "--format=%s", "main").includes("chore(version)")).toBe(false);
    expect(said.some((l) => l.startsWith("version:"))).toBe(false);
    expect(merges(gh.calls())).toEqual(["pr merge 21 --merge"]);
    expect(sh(root, "branch", "--show-current")).toBe("main");
    expect(readRecord(root)).toBeUndefined();
  });

  it("refuses a reused draft PR before the landing waits or merges", () => {
    const { root, bare } = withPending();
    write(
      root,
      "vibes.json",
      JSON.stringify({
        kind: "workbench",
        visibility: "private",
        publish: { strategy: "tags", prs: true },
        environments: { local: {} },
      }),
    );
    sh(root, "add", ".");
    sh(root, "commit", "-q", "-m", "chore(repo): GitHub mode");
    sh(root, "push", "-q", "origin", "feat/x");
    const gh = stubGh({ ...green, isDraft: true }, { merge: { branch: "feat/x", bare } });
    expect(() => ceremony(root, { env: gh.env, shell: passing, now, wait: fast, watch })).toThrow(
      /refused \(draft\)/,
    );
    expect(merges(gh.calls())).toEqual([]);
    expect(readRecord(root)?.done).toContain("pr");
  });
});
