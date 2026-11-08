import { describe, expect, it } from "vite-plus/test";
import { checkHooks } from "../../src/rules/hooks.ts";
import { repo } from "../fixtures.ts";

describe("checkHooks", () => {
  it("is quiet when .githooks/pre-push is there", () => {
    expect(checkHooks(repo({}))).toEqual([]);
  });

  it("flags a repo without .githooks/pre-push and names the fix", () => {
    const found = checkHooks(repo({ ".githooks/pre-push": null }));
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ rule: "hooks", severity: "warning", key: "pre-push" });
    expect(found[0]?.message).toContain("vibes-hooks install");
  });
});
