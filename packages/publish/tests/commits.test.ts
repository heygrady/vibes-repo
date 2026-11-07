import { describe, expect, it } from "vite-plus/test";
import { parseCommit } from "../src/index.ts";

describe("parseCommit", () => {
  it("reads type, scope and header", () => {
    expect(parseCommit("a", "Feat(block-store): add pages\n\nbody")).toEqual({
      sha: "a",
      type: "feat",
      scope: "block-store",
      breaking: false,
      header: "Feat(block-store): add pages",
    });
  });

  it("marks breaking from ! or a BREAKING CHANGE footer", () => {
    expect(parseCommit("a", "feat!: drop v1")?.breaking).toBe(true);
    expect(parseCommit("a", "fix(x)!: rename")?.breaking).toBe(true);
    expect(parseCommit("a", "fix: x\n\nBREAKING CHANGE: ids moved")?.breaking).toBe(true);
    expect(parseCommit("a", "fix: x\n\nBREAKING-CHANGE: ids moved")?.breaking).toBe(true);
  });

  it("returns undefined for a header that is not conventional", () => {
    expect(parseCommit("a", "Merge branch 'x'")).toBeUndefined();
    expect(parseCommit("a", "feat:")).toBeUndefined();
  });
});
