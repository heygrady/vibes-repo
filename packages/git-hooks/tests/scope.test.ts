import { describe, expect, it } from "vite-plus/test";
import { groupByScope, scopeOf } from "../src/index.ts";

describe("scopeOf", () => {
  it("names the workspace folder, devnotes, a skill, or repo", () => {
    expect(scopeOf("packages/block-store/src/a.py")).toBe("block-store");
    expect(scopeOf("tools/rented-gpu/x.py")).toBe("rented-gpu");
    expect(scopeOf(".devnotes/log/2026-11-06.md")).toBe("devnotes");
    expect(scopeOf("skills/work-loop/SKILL.md")).toBe("work-loop");
    expect(scopeOf("skills/package.json")).toBe("skills");
    expect(scopeOf("package.json")).toBe("repo");
  });

  it("groups files by scope", () => {
    expect([...groupByScope(["packages/a/x", "packages/a/y", "z"])]).toEqual([
      ["a", ["packages/a/x", "packages/a/y"]],
      ["repo", ["z"]],
    ]);
  });
});
