import { existsSync } from "node:fs";
import { join } from "node:path";
import { loadConfig, preCommit } from "@heygrady/git-hooks";
import { beforeAll, describe, expect, it } from "vite-plus/test";
import type { Shell } from "../../../src/features/ceremony/shell.ts";
import { makePlan } from "../../../src/features/commit/plan.ts";
import { sh, tempRepo, write } from "../../fixtures.ts";

beforeAll(() => {
  tempRepo.warm();
});

function workspace(root: string) {
  write(root, "packages/a/package.json", `{ "name": "@d/a", "version": "0.0.0" }\n`);
  sh(root, "add", ".");
  sh(root, "commit", "-q", "-m", "chore: workspaces");
}

describe("the plan's gates and pre-commit (one gate run per commit pass)", () => {
  it("runs check and test in the ci class and records them, so the commits reuse them", async () => {
    const { root } = tempRepo();
    write(
      root,
      "package.json",
      JSON.stringify({ name: "demo", private: true, scripts: { check: "x", test: "y" } }),
    );
    workspace(root);
    write(root, "packages/a/x.ts", "x");
    const envs: (string | undefined)[] = [];
    const shell: Shell = (_r, _c, args, env) => {
      envs.push(`${args[0]}:${env?.VIBES_ENV ?? "-"}`);
      return { status: 0, output: "ok" };
    };
    makePlan(root, { shell });
    expect(envs).toEqual(["fmt:-", "check:ci", "test:ci"]);
    sh(root, "add", "packages/a/x.ts");
    const hook = await preCommit(root, loadConfig(root));
    expect(hook.lines[0]).toBe("(same tree as the last check)");
  });

  it("records nothing for a quick plan (no gates): pre-commit runs them", () => {
    const { root } = tempRepo();
    workspace(root);
    write(root, "packages/a/x.ts", "x");
    makePlan(root, { gates: false });
    expect(existsSync(join(root, ".git/vibes-hooks/last.json"))).toBe(false);
  });
});
