import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vite-plus/test";
import { ceremony } from "../../../src/features/ceremony/ceremony.ts";
import {
  doneCommitMessage,
  isDoneCommit,
  mergeRetrying,
  waitSettled,
} from "../../../src/features/finish/done-commit.ts";
import { landPr } from "../../../src/features/land/land-pr.ts";
import { readLandRecord, writeLandRecord } from "../../../src/features/land/record.ts";
import { commit, sh, stubGh, tempRepo, write } from "../../fixtures.ts";
import { fast, green, logFile, now, passing } from "../ceremony/work.ts";
import { githubWork, landing, merges, ok, watch } from "../land/github-work.ts";

// The done line goes into the PR right before the merge (src/features/finish/done-commit.ts),
// here through `land` and the GitHub-mode ceremony; `finish` has its own in finish.test.ts.

beforeAll(() => {
  githubWork.warm();
  tempRepo.warm();
});

describe("the done commit's subject", () => {
  it("names the branch when it fits the 100-character header, and leaves it out when not", () => {
    expect(doneCommitMessage("feat/market-store-backfill")).toBe(
      "docs(devnotes): mark the feat/market-store-backfill release ceremony done",
    );
    const long = doneCommitMessage("feat/a-branch-name-long-enough-to-push-the-subject-past-it");
    expect(long).toBe("docs(devnotes): mark the release ceremony done");
    expect(long.length).toBeLessThanOrEqual(100);
  });
});

describe("recognising the done commit", () => {
  const marked = (root: string, subject: string, trailer?: string) => {
    write(root, "x.txt", subject);
    sh(root, "add", "x.txt");
    sh(root, "commit", "-q", "-m", subject, ...(trailer ? ["-m", trailer] : []));
  };

  it("finds it by its Vibes-Flow trailer, whatever the subject", () => {
    const { root } = tempRepo();
    marked(root, "docs(devnotes): anything readable at all", "Vibes-Flow: done feat/x");
    expect(isDoneCommit(root, "feat/x")).toBe(true);
    expect(isDoneCommit(root, "feat/y")).toBe(false);
    marked(root, "docs(devnotes): announce", "Vibes-Flow: announce feat/x");
    expect(isDoneCommit(root, "feat/x")).toBe(false);
  });

  it("still knows the subjects older flows wrote, with no trailer", () => {
    const { root } = tempRepo();
    for (const subject of [
      "docs(devnotes): RELEASE CEREMONY done feat/x",
      "docs(devnotes): mark the feat/x release ceremony done",
      "docs(devnotes): mark the release ceremony done",
    ]) {
      marked(root, subject);
      expect(isDoneCommit(root, "feat/x")).toBe(true);
    }
    marked(root, "docs(devnotes): log the day");
    expect(isDoneCommit(root, "feat/x")).toBe(false);
  });
});

describe("the done line in the PR", () => {
  it("reverts the done commit when the merge fails, and a rerun lands it with one done line", () => {
    const { root, bare } = githubWork();
    const head = sh(root, "rev-parse", "HEAD");
    // No merge answer: `gh pr merge` fails and PR #21 still reads open.
    const failing = stubGh(green, { runs: [ok("https://github.com/o/r/actions/runs/1")] });
    expect(() => landPr(root, { env: failing.env, now, wait: fast, watch })).toThrow(
      /gh pr merge 21 --merge failed/,
    );
    expect(sh(root, "log", "--format=%s", `${head}..HEAD`).split("\n")).toEqual([
      "docs(devnotes): revert the feat/x release ceremony done line",
      "docs(devnotes): mark the feat/x release ceremony done",
    ]);
    expect(sh(root, "rev-parse", "HEAD")).toBe(sh(bare, "rev-parse", "feat/x"));
    expect(sh(root, "log", "--format=%(trailers:key=Vibes-Flow,valueonly)", `${head}..HEAD`)).toBe(
      "revert-done feat/x\n\ndone feat/x",
    );
    expect(readFileSync(logFile(root), "utf8")).not.toContain("RELEASE CEREMONY done");
    expect(readLandRecord(root)?.done).toEqual(["ci"]);
    const r = landPr(root, { env: landing(bare).env, now, wait: fast, watch });
    expect(r.steps).toEqual(["merge", "release", "finish"]);
    expect(sh(root, "status", "--porcelain")).toBe("");
    const log = sh(root, "show", "HEAD:.devnotes/log/2026-11-08.md");
    expect(log.match(/RELEASE CEREMONY done: feat\/x/g)).toHaveLength(1);
  });

  it("refuses to merge from main, where the done line cannot be committed", () => {
    const { root, bare } = githubWork();
    writeLandRecord(root, { branch: "feat/x", pr: 21, done: ["ci"] });
    sh(root, "switch", "-q", "main");
    const gh = landing(bare);
    expect(() => landPr(root, { env: gh.env, now, wait: fast, watch })).toThrow(
      /ceremony-state[\s\S]*switch to feat\/x and rerun/,
    );
    expect(merges(gh.calls())).toEqual([]);
    expect(sh(root, "status", "--porcelain")).toBe("");
  });

  it("writes the done line into the operator's per-person log and stages that file", () => {
    const { root, bare } = githubWork();
    commit(root, ".devnotes/log/2026-11-07-bob.md", "# 2026-11-07 (bob)\n\n", "docs: bob");
    sh(root, "push", "-q", "origin", "feat/x");
    const before = process.env.VIBES_LOG_LOGIN;
    process.env.VIBES_LOG_LOGIN = "alice";
    try {
      landPr(root, { env: landing(bare).env, now, wait: fast, watch });
    } finally {
      if (before === undefined) delete process.env.VIBES_LOG_LOGIN;
      else process.env.VIBES_LOG_LOGIN = before;
    }
    expect(sh(root, "status", "--porcelain")).toBe("");
    expect(sh(root, "show", "HEAD:.devnotes/log/2026-11-08-alice.md")).toContain(
      "- RELEASE CEREMONY done: feat/x -> main (PR #21).",
    );
    expect(sh(root, "show", "HEAD:.devnotes/log/2026-11-08.md")).not.toContain("done");
  });

  it("per person: announces and closes in the operator's own day file, main left clean", () => {
    const { root, bare } = githubWork();
    commit(root, ".devnotes/log/2026-11-07-bob.md", "# 2026-11-07 (bob)\n\n", "docs: bob");
    sh(root, "push", "-q", "origin", "feat/x");
    const gh = stubGh(green, {
      merge: { branch: "feat/x", bare },
      runs: [ok("https://github.com/o/r/actions/runs/1")],
    });
    const before = process.env.VIBES_LOG_LOGIN;
    process.env.VIBES_LOG_LOGIN = "alice";
    try {
      ceremony(root, { env: gh.env, shell: passing, now, wait: fast, watch });
    } finally {
      if (before === undefined) delete process.env.VIBES_LOG_LOGIN;
      else process.env.VIBES_LOG_LOGIN = before;
    }
    expect(sh(root, "status", "--porcelain")).toBe("");
    const mine = sh(root, "show", "HEAD:.devnotes/log/2026-11-08-alice.md");
    expect(mine).toContain("- RELEASE CEREMONY: feat/x, 16:00");
    // The pr step commits the done line (the PR is open here, so it has a number) and does not
    // pass the ceremony's `now` on: it lands in the operator's file for the real day.
    const closed = sh(root, "grep", "-l", "RELEASE CEREMONY done", "HEAD", "--", ".devnotes/log");
    expect(closed).toMatch(/-alice\.md$/);
    expect(sh(root, "show", closed)).toContain("- RELEASE CEREMONY done: feat/x -> main (PR #21).");
  });
});

describe("settling after the done-line push", () => {
  it("waits until GitHub shows the pushed head with a known mergeability", () => {
    const seen = [
      { head: "old", mergeable: "MERGEABLE" },
      { head: "new", mergeable: "UNKNOWN" },
      { head: "new", mergeable: "MERGEABLE" },
    ];
    let reads = 0;
    waitSettled(() => seen[Math.min(reads++, seen.length - 1)]!, "new", 30);
    expect(reads).toBe(3);
  });

  it("gives up at its bound, leaving the refusal to the merge", () => {
    let reads = 0;
    waitSettled(() => (reads++, { head: "old" }), "new", 0);
    expect(reads).toBe(1);
  });

  it("retries GitHub's not-yet refusals and rethrows anything else", () => {
    let tries = 0;
    mergeRetrying(
      () => {
        if (++tries < 3)
          throw new Error("GraphQL: Base branch was modified. Review and try the merge again.");
      },
      30,
      0,
    );
    expect(tries).toBe(3);
    let other = 0;
    expect(() =>
      mergeRetrying(
        () => {
          other++;
          throw new Error("GraphQL: merge conflict");
        },
        30,
        0,
      ),
    ).toThrow(/conflict/);
    expect(other).toBe(1);
  });
});
