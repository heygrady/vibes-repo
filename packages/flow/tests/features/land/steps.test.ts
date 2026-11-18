import { describe, expect, it } from "vite-plus/test";
import "../../git-env.ts";
import { progressLines } from "../../../src/features/ceremony/progress.ts";
import {
  landProgress,
  pickVersionPr,
  releaseVerdict,
  VERSION_BRANCHES,
} from "../../../src/features/land/steps.ts";

const run = (status: string, conclusion = "", url = "u", databaseId = 1) => ({
  databaseId,
  status,
  conclusion,
  url,
  workflowName: "Release",
});

describe("the landing's decisions", () => {
  it("reads the release run on a commit: none, pending, green, red; the newest run counts", () => {
    expect(releaseVerdict([])).toEqual({ state: "none" });
    expect(releaseVerdict([run("in_progress")]).state).toBe("pending");
    expect(releaseVerdict([run("completed", "success", "a")])).toEqual({
      state: "green",
      url: "a",
    });
    expect(releaseVerdict([run("completed", "failure", "https://x/runs/9")])).toEqual({
      state: "red",
      url: "https://x/runs/9",
      conclusion: "failure",
    });
    const older = run("completed", "failure", "old", 1);
    expect(releaseVerdict([older, run("completed", "success", "new", 2)]).state).toBe("green");
  });

  it("calls a cancelled run superseded only when a newer run on main succeeded", () => {
    const cancelled = run("completed", "cancelled", "c", 5);
    expect(releaseVerdict([cancelled], [run("completed", "success", "n", 6)])).toEqual({
      state: "superseded",
      url: "c",
      by: "n",
    });
    // A newer run still going: wait for it.
    expect(releaseVerdict([cancelled], [run("in_progress", "", "n", 6)]).state).toBe("pending");
    // No newer run, an older success, or a newer one that failed: red.
    expect(releaseVerdict([cancelled]).state).toBe("red");
    expect(releaseVerdict([cancelled], [run("completed", "success", "o", 4)]).state).toBe("red");
    expect(releaseVerdict([cancelled], [run("completed", "failure", "n", 6)]).state).toBe("red");
  });

  it("finds the version PR by its branch: ours, or the changesets action's", () => {
    expect(VERSION_BRANCHES).toEqual(["chore/version-packages", "changeset-release/main"]);
    const open = [
      { number: 3, headRefName: "feat/x" },
      { number: 4, headRefName: "changeset-release/main" },
    ];
    expect(pickVersionPr(open)?.number).toBe(4);
    expect(pickVersionPr([{ number: 5, headRefName: "chore/version-packages" }])?.number).toBe(5);
    expect(pickVersionPr([open[0]!])).toBeUndefined();
  });

  it("shows the landing as check boxes with the command beside the first open step", () => {
    expect(landProgress(["ci", "merge"])).toEqual([
      "[x] ci",
      "[x] merge",
      "[ ] release   <- next: yarn vibes-flow land",
      "[ ] version PR",
      "[ ] publish",
      "[ ] finish",
    ]);
  });

  it("shows the ceremony in GitHub mode with the landing's steps in place of land", () => {
    const lines = progressLines(["announce", "clean", "pin", "gate", "pr"], "checkpoint", true, [
      "ci",
    ]);
    expect(lines).toEqual([
      "[x] announce",
      "[x] clean",
      "[x] pin",
      "[x] gate",
      "[x] pr",
      "--- lands on green: merge, CI versions on main, the version PR, publish",
      "[x] ci",
      "[ ] merge     <- next: yarn vibes-flow ceremony",
      "[ ] release",
      "[ ] version PR",
      "[ ] publish",
      "[ ] finish",
      "[ ] next",
    ]);
    // Once the land step is done, every landing box is checked from the ceremony's record.
    const landed = progressLines(
      ["announce", "clean", "pin", "gate", "pr", "land"],
      "checkpoint",
      true,
    );
    expect(landed.at(-1)).toBe("[ ] next      <- next: yarn vibes-flow ceremony");
    expect(landed.filter((l) => l.startsWith("[x]"))).toHaveLength(11);
  });
});
