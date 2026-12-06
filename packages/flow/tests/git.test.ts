import { beforeAll, describe, expect, it } from "vite-plus/test";
import { currentBranch, flowRemote, isFixedFact, withGitMemo } from "../src/git.ts";
import { sh, tempRepo } from "./fixtures.ts";
import { countGit } from "./spawns.ts";

beforeAll(() => {
  tempRepo.warm();
});

describe("the lookup cache", () => {
  it("holds only facts no step of a run changes", () => {
    for (const fixed of [
      ["remote", "get-url", "origin"],
      ["rev-parse", "--show-toplevel"],
      ["rev-parse", "--path-format=absolute", "--git-common-dir"],
      ["rev-parse", "--git-path", "vibes-flow-lock.json"],
      ["config", "--get", "core.ignorecase"],
    ])
      expect(isFixedFact(fixed)).toBe(true);
    // A switch, commit, fetch, push or `push -u` changes these: never cached.
    for (const moving of [
      ["branch", "--show-current"],
      ["rev-parse", "HEAD"],
      ["rev-parse", "--verify", "-q", "refs/remotes/origin/feat/x"],
      ["config", "--get", "branch.feat/x.merge"],
      ["status", "--porcelain"],
      ["remote", "add", "origin", "x"],
    ])
      expect(isFixedFact(moving)).toBe(false);
  });

  it("asks a fixed fact once per run, a moving one every time, and forgets both when the run ends", () => {
    const { root } = tempRepo();
    const { calls } = countGit(() =>
      withGitMemo(() => {
        flowRemote(root);
        flowRemote(root);
        sh(root, "switch", "-q", "-c", "feat/x");
        expect(currentBranch(root)).toBe("feat/x");
        sh(root, "switch", "-q", "main");
        expect(currentBranch(root)).toBe("main");
      }),
    );
    expect(calls.filter((c) => c === "remote get-url origin")).toHaveLength(1);
    expect(calls.filter((c) => c === "branch --show-current")).toHaveLength(2);
    // The next run asks again: a remote removed between commands is seen.
    sh(root, "remote", "remove", "origin");
    expect(withGitMemo(() => flowRemote(root))).toBeUndefined();
  });
});
