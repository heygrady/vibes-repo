import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { prBody } from "../../../src/features/ceremony/pr-body.ts";
import { write } from "../../fixtures.ts";
import { TEMPLATE } from "./work.ts";

const parts = {
  summary: "make the thing",
  changes: ["feat(a): add the thing"],
  validation: ["[x] `yarn check` and `yarn test` passed"],
  artifacts: "None.",
};

describe("the PR body", () => {
  it("fills the template's sections and drops its comment, keeping sections it has nothing for", () => {
    const root = mkdtempSync(join(tmpdir(), "flow-body-"));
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
    const root = mkdtempSync(join(tmpdir(), "flow-body-"));
    expect(prBody(root, { ...parts, changes: [] })).toContain("## Changes\n\n- (no commits)");
    rmSync(root, { recursive: true, force: true });
  });
});
