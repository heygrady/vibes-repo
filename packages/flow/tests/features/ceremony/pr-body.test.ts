import { rmSync } from "node:fs";
import { describe, expect, it } from "vite-plus/test";
import { prBody } from "../../../src/features/ceremony/pr-body.ts";
import { pendingVersions } from "../../../src/features/ceremony/pr-step.ts";
import { commit, sh, write } from "../../fixtures.ts";
import { TEMPLATE } from "./work.ts";
import { tempDir } from "../../temp.ts";

const parts = {
  summary: "make the thing",
  changes: ["feat(a): add the thing"],
  validation: ["[x] `yarn check` and `yarn test` passed"],
  artifacts: "None.",
};

describe("the PR body", () => {
  it("fills the template's sections and drops its comment, keeping sections it has nothing for", () => {
    const root = tempDir("flow-body-");
    write(root, ".github/pull_request_template.md", TEMPLATE);
    const body = prBody(root, parts);
    expect(body).not.toContain("<!--");
    expect(body).toContain("## Summary\n\nmake the thing");
    expect(body).toContain("- feat(a): add the thing");
    expect(body).toContain("- [x] `yarn check` and `yarn test` passed");
    expect(body).toContain("## Gates touched\n\nNone.");
    rmSync(root, { recursive: true, force: true });
  });

  it("writes the sections plainly without a template", () => {
    const root = tempDir("flow-body-");
    expect(prBody(root, { ...parts, changes: [] })).toContain("## Changes\n\n- (no commits)");
    rmSync(root, { recursive: true, force: true });
  });
});

describe("the pending versions in the PR body", () => {
  it("lists what CI versions once the branch merges, from git history", () => {
    const root = tempDir("flow-pending-");
    sh(root, "init", "-q", "-b", "main");
    sh(root, "config", "user.email", "test@example.com");
    sh(root, "config", "user.name", "Test");
    write(
      root,
      "vibes.json",
      JSON.stringify({
        kind: "library",
        visibility: "private",
        publish: { strategy: "tags" },
        environments: { local: {} },
      }),
    );
    write(root, "packages/a/package.json", `{ "name": "@d/a", "version": "0.1.0" }\n`);
    sh(root, "add", ".");
    sh(root, "commit", "-q", "-m", "chore: init");
    expect(pendingVersions(root)).toBe("");
    commit(root, "packages/a/x.ts", "x", "fix(a): x");
    expect(pendingVersions(root)).toBe(
      [
        "Pending versions (`vibes-publish status`; CI versions them once this merges):",
        "",
        "- a 0.1.0 -> 0.1.1 (patch) from 1 commit(s) since the start",
      ].join("\n"),
    );
  });
});
