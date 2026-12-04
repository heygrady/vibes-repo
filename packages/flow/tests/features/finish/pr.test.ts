import { beforeAll, describe, expect, it } from "vite-plus/test";
import { blockers, nextStep, type FlowFacts } from "../../../src/features/finish/next-step.ts";
import { checksState, prFromGh, readPr } from "../../../src/features/finish/pr.ts";
import { formatRefusal, REFUSALS } from "../../../src/features/finish/refusals.ts";
import { sh, stubGh, tempRepo } from "../../fixtures.ts";
import { waitForChecks } from "../../../src/features/finish/wait.ts";

beforeAll(() => {
  tempRepo.warm();
});

const ok = { status: "COMPLETED", conclusion: "SUCCESS" };

describe("the PR state machine", () => {
  it("maps checks: red beats pending beats green; none is green", () => {
    expect(checksState([])).toBe("green");
    expect(checksState(null)).toBe("green");
    expect(checksState([ok, { status: "IN_PROGRESS", conclusion: "" }])).toBe("pending");
    expect(
      checksState([{ status: "QUEUED" }, { status: "COMPLETED", conclusion: "FAILURE" }]),
    ).toBe("red");
    expect(checksState([{ state: "PENDING" }])).toBe("pending");
    expect(checksState([{ state: "ERROR" }])).toBe("red");
    expect(checksState([ok, { state: "SUCCESS" }])).toBe("green");
  });

  it("maps gh's states", () => {
    const base = { number: 3, url: "u", mergeable: "MERGEABLE" };
    expect(prFromGh({ ...base, state: "MERGED" }).state).toBe("merged");
    expect(prFromGh({ ...base, state: "CLOSED" }).state).toBe("closed");
    expect(prFromGh({ ...base, state: "OPEN", statusCheckRollup: [ok] }).state).toBe("open-green");
    expect(
      prFromGh({ ...base, state: "OPEN", statusCheckRollup: [{ status: "QUEUED" }] }).state,
    ).toBe("open-pending");
    expect(
      prFromGh({ ...base, state: "OPEN", statusCheckRollup: [{ conclusion: "FAILURE" }] }).state,
    ).toBe("open-red");
  });

  it("asks gh for the branch and reads none, errors and answers", () => {
    const { root } = tempRepo();
    const none = stubGh(undefined);
    expect(readPr(root, "feat/x", none.env)).toEqual({ state: "none" });
    expect(none.calls()).toEqual([
      "pr view feat/x --json state,mergeable,statusCheckRollup,number,url,headRefOid,mergeCommit,isDraft",
    ]);
    const open = stubGh({
      state: "OPEN",
      number: 9,
      url: "u",
      mergeable: "MERGEABLE",
      statusCheckRollup: [ok],
    });
    expect(readPr(root, "feat/x", open.env)).toMatchObject({ state: "open-green", number: 9 });
    expect(readPr(root, "feat/x", { PATH: "/nonexistent" }).error).toContain("gh not available");
  });
});

describe("checks on the PR's current head", () => {
  const failed = { status: "COMPLETED", conclusion: "FAILURE", detailsUrl: "u" };
  const prAt = (head: string, rollup: object[]) => ({
    state: "OPEN",
    number: 9,
    url: "u",
    mergeable: "MERGEABLE",
    headRefOid: head,
    statusCheckRollup: rollup,
  });

  function pushed() {
    const { root } = tempRepo();
    const head = sh(root, "rev-parse", "HEAD").trim();
    sh(root, "update-ref", "refs/remotes/origin/feat/x", head);
    return { root, head };
  }

  it("reads the old head's failed run as pending, not red", () => {
    const { root } = pushed();
    const gh = stubGh(prAt("0".repeat(40), [failed]));
    expect(readPr(root, "feat/x", gh.env)).toMatchObject({
      state: "open-pending",
      staleHead: true,
    });
  });

  it("reads the checks once GitHub's head is the pushed commit", () => {
    const { root, head } = pushed();
    expect(readPr(root, "feat/x", stubGh(prAt(head, [failed])).env).state).toBe("open-red");
    expect(readPr(root, "feat/x", stubGh(prAt(head, [ok])).env).state).toBe("open-green");
  });

  it("waits on a stale head, bounded, and never refuses red-ci for the old run", () => {
    const { root } = pushed();
    const gh = stubGh(prAt("0".repeat(40), [failed]));
    expect(() =>
      waitForChecks(root, "feat/x", { env: gh.env, pollSeconds: 0, polls: 20, emptyPolls: 2 }),
    ).toThrow(/ci-timeout/);
    expect(gh.calls()).toHaveLength(3);
  });

  it("refuses red CI naming each failing check's URL", () => {
    const { root, head } = pushed();
    const red = prAt(head, [{ ...failed, detailsUrl: "https://ci/run/9" }]);
    expect(() =>
      waitForChecks(root, "feat/x", { env: stubGh(red).env, pollSeconds: 0, polls: 3 }),
    ).toThrow(/red-ci[\s\S]*https:\/\/ci\/run\/9/);
  });

  it("refuses a draft at the first look, green or not, without waiting", () => {
    const { root, head } = pushed();
    const draft = stubGh({ ...prAt(head, [{ status: "IN_PROGRESS" }]), isDraft: true });
    expect(() =>
      waitForChecks(root, "feat/x", { env: draft.env, pollSeconds: 0, polls: 3 }),
    ).toThrow(/refused \(draft\)[\s\S]*drafts never merge/);
    expect(draft.calls()).toHaveLength(1);
    expect(prFromGh({ state: "OPEN", isDraft: true }).draft).toBe(true);
  });

  it("times out on checks that stay pending", () => {
    const { root, head } = pushed();
    const pending = stubGh(prAt(head, [{ status: "IN_PROGRESS" }]));
    expect(() =>
      waitForChecks(root, "feat/x", { env: pending.env, pollSeconds: 0, polls: 3 }),
    ).toThrow(/ci-timeout/);
    expect(pending.calls()).toHaveLength(3);
  });
});

const green: FlowFacts = {
  branch: "feat/x",
  dirty: 0,
  unpushed: 0,
  pr: { state: "open-green", number: 4, mergeable: "MERGEABLE" },
  reusedBranch: false,
  holds: 0,
  ceremonies: 0,
  linked: 0,
};

describe("refusals and the next step", () => {
  it("lets a clean green PR through and says to run the ceremony", () => {
    expect(blockers(green)).toEqual([]);
    expect(nextStep(green)).toBe("green, no holds: run `vibes-flow ceremony`");
  });

  it("names the rule for each thing that blocks a merge", () => {
    const ids = (f: Partial<FlowFacts>) => blockers({ ...green, ...f }).map((r) => r.id);
    expect(ids({ branch: "main" })).toEqual(["on-main"]);
    expect(ids({ branch: undefined })).toEqual(["on-main"]);
    expect(ids({ pr: { state: "none" } })).toEqual(["no-pr"]);
    expect(ids({ pr: { state: "open-red" } })).toEqual(["red-ci"]);
    expect(ids({ pr: { state: "open-pending" } })).toEqual(["pending-ci"]);
    expect(ids({ pr: { state: "open-green", mergeable: "CONFLICTING" } })).toEqual([
      "not-mergeable",
    ]);
    expect(ids({ holds: 1, linked: 2, dirty: 1, unpushed: 1 })).toEqual([
      "hold",
      "links",
      "unpushed",
    ]);
    // Uncommitted files are not in the merge; the finish carries them to main.
    expect(ids({ dirty: 4 })).toEqual([]);
  });

  it("picks the next step in order of urgency", () => {
    const step = (f: Partial<FlowFacts>) => nextStep({ ...green, ...f });
    expect(step({ branch: "main" })).toContain("on main");
    expect(step({ pr: { state: "open-red" } })).toContain("red");
    expect(step({ pr: { state: "open-pending" } })).toContain("wait");
    expect(step({ dirty: 3 })).toContain("3 dirty");
    expect(step({ unpushed: 2 })).toContain("git push origin HEAD --follow-tags");
    expect(step({ pr: { state: "none" } })).toContain("no PR yet");
    expect(step({ holds: 1 })).toContain("hold");
    expect(step({ linked: 1 })).toContain("pin");
    expect(step({ pr: { state: "merged", number: 2 }, reusedBranch: true })).toContain(
      "already merged",
    );
    expect(step({ pr: { state: "merged", number: 2, mergeCommit: "abcdef123" } })).toContain(
      "merged at abcdef1: run `vibes-flow finish`",
    );
    // A merged PR with dirty files: finish (a commit there would be stranded).
    expect(step({ pr: { state: "merged", number: 2 }, dirty: 3 })).toContain("vibes-flow finish");
    expect(step({ pr: { state: "open-red" } })).toBe(
      "CI is red: fix the cause on the branch and push",
    );
  });

  it("formats a refusal with its rule and fix, and has no way around the rules", () => {
    expect(formatRefusal(REFUSALS["red-ci"])).toMatch(/^refused \(red-ci\): .*Fix: /);
    expect(REFUSALS.admin.fix).toContain("no override");
  });
});
