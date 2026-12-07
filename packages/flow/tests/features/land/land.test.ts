import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vite-plus/test";
import { ceremony } from "../../../src/features/ceremony/ceremony.ts";
import { readRecord } from "../../../src/features/ceremony/resume.ts";
import { landPr } from "../../../src/features/land/land-pr.ts";
import { readLandRecord, writeLandRecord } from "../../../src/features/land/record.ts";
import { commit, sh, stubGh, write } from "../../fixtures.ts";
import { fast, green, logFile, now, passing, withPending } from "../ceremony/work.ts";
import { countGit, remoteFetches, repeatedFacts } from "../../spawns.ts";
import { githubWork, landing, merges, ok, watch } from "./github-work.ts";

const redPr = {
  ...green,
  statusCheckRollup: [{ status: "COMPLETED", conclusion: "FAILURE", detailsUrl: "https://ci/1" }],
};
const pushes = (calls: readonly string[]) =>
  calls.filter((c) => /^push\b/.test(c) && !c.includes("--delete"));

beforeAll(() => {
  githubWork.warm();
  withPending.warm();
});

describe("vibes-flow land, through the stub gh", () => {
  it("waits for CI, merges, watches the release run on the merge, then finishes clean", () => {
    const { root, bare } = githubWork();
    const gh = landing(bare);
    const said: string[] = [];
    const { result: r, calls } = countGit(() =>
      landPr(root, { env: gh.env, now, wait: fast, watch, say: (l) => said.push(l) }),
    );
    expect(r.steps).toEqual(["ci", "merge", "release", "finish"]);
    // The lookup cache (docs/run.md): each fixed fact asked once, one fetch, and a ceiling on the
    // git processes (40 when written, 51 before the cache) so a repeated lookup shows.
    expect(repeatedFacts(calls)).toEqual([]);
    expect(remoteFetches(calls)).toEqual(["fetch -q --prune origin"]);
    expect(calls.length).toBeLessThanOrEqual(44);
    expect(r).toMatchObject({ branch: "feat/x", pr: 21, versioned: true });
    expect(merges(gh.calls())).toEqual(["pr merge 21 --merge"]);
    expect(gh.calls().join("\n")).not.toMatch(/--admin|--auto/);
    expect(said).toContain("[x] ci: checks green on PR #21");
    expect(gh.calls()).toContain(
      `run list --workflow release.yml --commit ${r.mergeCommit} --json databaseId,status,conclusion,url,workflowName --limit 20`,
    );
    // An up-to-date main holding the merge; the branch gone here and on origin.
    expect(sh(root, "branch", "--show-current")).toBe("main");
    expect(sh(root, "rev-parse", "HEAD")).toBe(sh(bare, "rev-parse", "main"));
    expect(sh(root, "log", "-1", "--format=%s")).toBe("Merge pull request #21");
    expect(sh(root, "branch", "--list", "feat/x")).toBe("");
    expect(sh(bare, "branch", "--list", "feat/x")).toBe("");
    // The done line came in with PR #21; nothing is written on main, so it is clean.
    expect(sh(root, "status", "--porcelain")).toBe("");
    expect(sh(root, "show", "HEAD:.devnotes/log/2026-11-08.md")).toContain(
      "- RELEASE CEREMONY done: feat/x -> main (PR #21). No feature branch open.",
    );
    expect(said).toContain("finish: log: the done line came in with PR #21; main is clean");
    expect(said.find((l) => l.startsWith("finish: pull:"))).not.toContain("version PR");
    expect(readLandRecord(root)).toBeUndefined();
  });

  it("under a required check, pushes the done line before the CI wait: one run, one merge", () => {
    const { root, bare } = githubWork();
    const gh = landing(bare, { required: { reads: 2 } });
    const r = landPr(root, { env: gh.env, now, wait: fast, watch });
    expect(r.steps).toContain("merge");
    // The ruleset never refused: the one merge attempt came after the run on the done commit.
    expect(merges(gh.calls())).toEqual(["pr merge 21 --merge"]);
    // Seen: the PR's head as pushed (its run superseded) and the done commit, which merged.
    expect(gh.runs()).toHaveLength(2);
    expect(sh(root, "rev-parse", "HEAD^{/Merge pull request #21}^2")).toBe(gh.runs()[1]);
    expect(sh(root, "log", "--format=%s", "HEAD^{/Merge pull request #21}^2", "-3")).not.toMatch(
      /revert/,
    );
  });

  it("under a required check, a rerun after a refused merge waits for the new head's run", () => {
    const { root, bare } = githubWork();
    // PR #174's state: CI waited on before, the merge refused and reverted, the record at ci.
    writeLandRecord(root, { branch: "feat/x", pr: 21, done: ["ci"] });
    const gh = landing(bare, { required: { reads: 2 } });
    const said: string[] = [];
    landPr(root, { env: gh.env, now, wait: fast, watch, say: (l) => said.push(l) });
    expect(merges(gh.calls())).toEqual(["pr merge 21 --merge"]);
    expect(said.join("\n")).not.toMatch(/reverted/);
    expect(gh.runs()).toHaveLength(2);
  });

  it("under a required check, a CI timeout on the done commit keeps it and merges nothing", () => {
    const { root, bare } = githubWork();
    const gh = landing(bare, { required: { reads: 99 } });
    expect(() => landPr(root, { env: gh.env, now, wait: fast, watch })).toThrow(/ci-timeout/);
    expect(merges(gh.calls())).toEqual([]);
    expect(sh(root, "log", "-1", "--format=%s")).toBe(
      "docs(devnotes): mark the feat/x release ceremony done",
    );
    expect(sh(bare, "rev-parse", "feat/x")).toBe(sh(root, "rev-parse", "HEAD"));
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

  it("red CI keeps the done commit; a fix committed on top is pushed once and lands, no done-line churn", () => {
    const { root, bare } = githubWork();
    const base = sh(root, "rev-parse", "HEAD");
    const said: string[] = [];
    const red = stubGh(redPr, { merge: { branch: "feat/x", bare } });
    expect(() => landPr(root, { env: red.env, now, wait: fast, watch })).toThrow(
      /refused \(red-ci\)[\s\S]*the done commit stays on feat\/x: commit the fix and rerun/,
    );
    const done = sh(root, "rev-parse", "HEAD");
    expect(sh(bare, "rev-parse", "feat/x")).toBe(done);
    expect(readLandRecord(root)?.done).toEqual([]);
    // The fix, committed and not pushed (a repo with publish.push false): the resume sends it.
    commit(root, "a.txt", "fixed", "fix(a): the red check");
    const fix = sh(root, "rev-parse", "HEAD");
    const gh = landing(bare, { required: { reads: 1 } });
    const { result: r, calls } = countGit(() =>
      landPr(root, { env: gh.env, now, wait: fast, watch, say: (l) => said.push(l) }),
    );
    expect(r.steps).toEqual(["ci", "merge", "release", "finish"]);
    expect(pushes(calls)).toEqual(["push -q origin feat/x"]);
    expect(said).toContain(
      "log: RELEASE CEREMONY done already on feat/x and pushed; it lands with PR #21",
    );
    // What merged: the fix on top of the one done commit; no revert, no second done commit.
    const merged = sh(root, "rev-parse", "HEAD^{/Merge pull request #21}^2");
    expect(merged).toBe(fix);
    expect(sh(root, "log", "--format=%s", `${base}..${merged}`).split("\n")).toEqual([
      "fix(a): the red check",
      "docs(devnotes): mark the feat/x release ceremony done",
    ]);
    expect(sh(root, "rev-parse", `${merged}^`)).toBe(done);
    // CI ran on the fix's head; the done head read once at the gate, before the push.
    expect(gh.runs().at(-1)).toBe(fix);
    const log = sh(root, "show", "HEAD:.devnotes/log/2026-11-08.md");
    expect(log.match(/RELEASE CEREMONY done: feat\/x/g)).toHaveLength(1);
  });

  it("a resume with nothing new pushes nothing: it waits on the head's runs, a re-run included", () => {
    const { root, bare } = githubWork();
    const red = stubGh(redPr, { merge: { branch: "feat/x", bare } });
    expect(() => landPr(root, { env: red.env, now, wait: fast, watch })).toThrow(/red-ci/);
    const done = sh(root, "rev-parse", "HEAD");
    // Rerun while still red: refused again, nothing committed, nothing pushed.
    const again = countGit(() =>
      expect(() => landPr(root, { env: red.env, now, wait: fast, watch })).toThrow(/red-ci/),
    );
    expect(pushes(again.calls)).toEqual([]);
    expect(sh(root, "rev-parse", "HEAD")).toBe(done);
    // The owner re-ran the failed job: pending on the same head for a look, then green.
    const gh = landing(bare, { required: { reads: 1 } });
    const { calls } = countGit(() => landPr(root, { env: gh.env, now, wait: fast, watch }));
    expect(pushes(calls)).toEqual([]);
    expect(gh.runs()).toEqual([done]);
    expect(merges(gh.calls())).toEqual(["pr merge 21 --merge"]);
    expect(sh(root, "rev-parse", "HEAD^{/Merge pull request #21}^2")).toBe(done);
  });

  it("a resume after someone else pushed the fix fast-forwards and waits on their head", () => {
    const { root, bare } = githubWork();
    const red = stubGh(redPr, { merge: { branch: "feat/x", bare } });
    expect(() => landPr(root, { env: red.env, now, wait: fast, watch })).toThrow(/red-ci/);
    // Another clone pushes the fix on top of the done commit.
    const other = sh(root, "rev-parse", "HEAD");
    sh(root, "switch", "-q", "-c", "elsewhere");
    commit(root, "a.txt", "fixed elsewhere", "fix(a): their fix");
    sh(root, "push", "-q", "origin", "elsewhere:feat/x");
    const theirs = sh(root, "rev-parse", "HEAD");
    sh(root, "switch", "-q", "feat/x");
    sh(root, "branch", "-q", "-D", "elsewhere");
    expect(sh(root, "rev-parse", "HEAD")).toBe(other);
    const gh = landing(bare, { required: { reads: 1 } });
    const { calls } = countGit(() => landPr(root, { env: gh.env, now, wait: fast, watch }));
    expect(pushes(calls)).toEqual([]);
    expect(sh(root, "rev-parse", "HEAD^{/Merge pull request #21}^2")).toBe(theirs);
  });

  it("hands back at the release watch (no run, a failed run), then resumes from main without merging again", () => {
    const { root, bare } = githubWork();
    const gh = landing(bare, { runs: [] });
    const land = (say?: (l: string) => void) =>
      landPr(root, { env: gh.env, now, wait: fast, watch, say });
    expect(() => land()).toThrow(
      /refused \(ci-timeout\)[\s\S]*release\.yml workflow never started on \w{7}/,
    );
    expect(readLandRecord(root)?.done).toEqual(["ci", "merge"]);
    const failed = { ...ok("https://github.com/o/r/actions/runs/7"), conclusion: "failure" };
    gh.set("runs", [failed]);
    expect(() => land()).toThrow(
      /refused \(workflow-failed\)[\s\S]*release\.yml run on \w{7} ended failure: \S*actions\/runs\/7/,
    );
    expect(readLandRecord(root)?.done).toEqual(["ci", "merge"]);
    // The owner reruns the flaky run on GitHub, and (say) moves the tree to main by hand.
    gh.set("runs", [ok("https://github.com/o/r/actions/runs/7")]);
    sh(root, "switch", "-q", "main");
    const r = land();
    expect(r.steps).toEqual(["release", "finish"]);
    expect(merges(gh.calls())).toEqual(["pr merge 21 --merge"]);
    expect(sh(root, "branch", "--list", "feat/x")).toBe("");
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
    expect(merges(gh.calls())).toEqual(["pr merge 21 --merge"]);
  });

  it("skips the release watch when the PR changes no CHANGELOG.md: nothing was versioned", () => {
    const { root, bare } = githubWork();
    sh(root, "rm", "-q", "packages/a/CHANGELOG.md");
    sh(root, "commit", "-q", "-m", "chore: drop the changelog");
    sh(root, "push", "-q", "origin", "feat/x");
    const gh = landing(bare);
    const said: string[] = [];
    const r = landPr(root, { env: gh.env, now, wait: fast, watch, say: (l) => said.push(l) });
    expect(r).toMatchObject({ versioned: false, steps: ["ci", "merge", "release", "finish"] });
    expect(gh.calls().some((c) => c.startsWith("run list --workflow release.yml"))).toBe(false);
    expect(said).toContain(
      "[x] release: nothing versioned: no release run to watch (release.yml runs on a CHANGELOG change)",
    );
    expect(sh(root, "branch", "--show-current")).toBe("main");
    expect(readLandRecord(root)).toBeUndefined();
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

  it("from main with no landing open, does nothing", () => {
    const { root, bare } = githubWork();
    sh(root, "switch", "-q", "main");
    const gh = landing(bare);
    const said: string[] = [];
    const r = landPr(root, { env: gh.env, wait: fast, watch, say: (l) => said.push(l) });
    expect(r.steps).toEqual([]);
    expect(said).toContain("nothing to land: no landing is open");
    expect(merges(gh.calls())).toEqual([]);
  });
});

describe("the ceremony in GitHub mode", () => {
  it("versions on the branch (commits, no tags), pushes one head for CI, and lands the PR in the same run", () => {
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
    const { result: r, calls } = countGit(() =>
      ceremony(root, {
        env: gh.env,
        shell: passing,
        now,
        wait: fast,
        watch,
        say: (l) => said.push(l),
      }),
    );
    expect(r.steps).toEqual(["announce", "clean", "pin", "gate", "version", "pr", "land", "next"]);
    // The lookup cache, across the ceremony and the landing inside it (90 git processes when
    // written, 107 before the cache).
    expect(repeatedFacts(calls)).toEqual([]);
    expect(remoteFetches(calls)).toEqual(["fetch -q --prune origin"]);
    expect(calls.length).toBeLessThanOrEqual(99);
    expect(r).toMatchObject({ merged: true, pr: 21, landed: { steps: expect.any(Array) } });
    // Versioned on the branch (so main has the commits through the merge), but not tagged: CI tags.
    expect(sh(root, "log", "--format=%s", "main")).toContain("chore(version)");
    expect(sh(root, "tag", "--list")).toBe("");
    expect(sh(bare, "tag", "--list")).toBe("");
    expect(said.some((l) => l.startsWith("version:"))).toBe(true);
    expect(merges(gh.calls())).toEqual(["pr merge 21 --merge"]);
    expect(sh(root, "branch", "--show-current")).toBe("main");
    expect(sh(root, "status", "--porcelain")).toBe("");
    // (The pr step does not pass the ceremony's `now` on, so the line sits in the real day's log.)
    expect(
      sh(root, "grep", "-h", "RELEASE CEREMONY done", "HEAD", "--", ".devnotes/log"),
    ).toContain("- RELEASE CEREMONY done: feat/x -> main (by PR). No feature branch open.");
    // CI economy: the head pushed when the PR opened is the done commit, the one that merged.
    const merged = sh(root, "rev-parse", "HEAD^{/Merge pull request #21}^2");
    expect(gh.createdHead()).toBe(merged);
    expect(sh(root, "log", "-1", "--format=%s", merged)).toBe(
      "docs(devnotes): mark the feat/x release ceremony done",
    );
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
