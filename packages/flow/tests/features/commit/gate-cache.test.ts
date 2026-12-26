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
    expect(hook.lines).toContain("(same tree as the last check)"); // a low disk adds a line
  });

  it("says what runs, and a gate stopped at its limit is red and not recorded", () => {
    const { root } = tempRepo();
    workspace(root);
    write(root, "packages/a/x.ts", "x");
    const limits: (number | undefined)[] = [];
    const said: string[] = [];
    const shell: Shell = (_r, _c, args, _env, timeoutMs) => {
      limits.push(timeoutMs);
      return args[0] === "test"
        ? { status: 1, output: "half way", timedOut: true }
        : { status: 0, output: "ok" };
    };
    const plan = makePlan(root, { shell, gateMinutes: 2, say: (line) => said.push(line) });
    expect(limits).toEqual([120_000, 120_000, 120_000]);
    expect(said).toContain("yarn check: running (stopped after 2 min)");
    expect(said.at(-1)).toMatch(/^yarn test: stopped at 2 min/);
    expect(plan.gates.at(-1)).toMatchObject({ ok: false });
    expect(plan.gates.at(-1)!.output).toContain("stopped at its 2 min limit");
    expect(plan.groups).toHaveLength(1);
    expect(existsSync(join(root, ".git/vibes-hooks/last.json"))).toBe(false);
  });

  it("records nothing for a quick plan (no gates): pre-commit runs them", () => {
    const { root } = tempRepo();
    workspace(root);
    write(root, "packages/a/x.ts", "x");
    makePlan(root, { gates: false });
    expect(existsSync(join(root, ".git/vibes-hooks/last.json"))).toBe(false);
  });
});
