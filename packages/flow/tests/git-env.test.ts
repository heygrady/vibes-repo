import { describe, expect, it } from "vite-plus/test";
import { scrubGitEnv } from "./git-env.ts";
import { buildRepo, sh } from "./fixtures.ts";

describe("git environment isolation", () => {
  it("removes every GIT_* variable", () => {
    const env = { GIT_DIR: "/x", GIT_WORK_TREE: "/y", GIT_INDEX_FILE: "/z", PATH: "/bin" };
    expect(scrubGitEnv(env).sort()).toEqual(["GIT_DIR", "GIT_INDEX_FILE", "GIT_WORK_TREE"]);
    expect(env).toEqual({ PATH: "/bin" });
  });

  it("a temp repo ignores a GIT_DIR set before the test file loads", () => {
    expect(Object.keys(process.env).filter((k) => k.startsWith("GIT_"))).toEqual([]);
    const { root } = buildRepo();
    expect(sh(root, "rev-parse", "--show-toplevel")).toContain("vibes-flow-");
  });
});
