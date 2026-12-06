import { execFileSync } from "node:child_process";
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

describe("checkHooks: core.hooksPath", () => {
  const git = (cwd: string, ...args: string[]) =>
    execFileSync("git", args, { cwd, stdio: "ignore" });

  it("warns when core.hooksPath points somewhere other than .githooks (a postinstall took it back)", () => {
    const root = repo({});
    git(root, "init", "-q");
    git(root, "config", "core.hooksPath", ".vite-hooks/_");
    const found = checkHooks(root);
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ rule: "hooks", severity: "warning", key: "hooksPath" });
    expect(found[0]?.message).toContain(".vite-hooks/_");
    expect(found[0]?.message).toContain("postinstall");
    git(root, "config", "core.hooksPath", ".githooks");
    expect(checkHooks(root)).toEqual([]);
  });

  it("is quiet for an absolute core.hooksPath that names this checkout's .githooks", () => {
    const root = repo({});
    git(root, "init", "-q");
    git(root, "config", "core.hooksPath", `${root}/.githooks/`);
    expect(checkHooks(root)).toEqual([]);
  });
});
