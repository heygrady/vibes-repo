import { describe, expect, it } from "vite-plus/test";
import { checkRootFanout } from "../src/rules/index.ts";
import { tempRepo } from "./fixtures.ts";

const pkg = (scripts: Record<string, string>) => JSON.stringify({ scripts });
const fanout = (script: string) => `yarn workspaces foreach -A --exclude . run ${script}`;

/** The findings for a repo with these files and workspaces, as `<severity> <key>`. */
function found(files: Record<string, string>, dirs: string[] = []): string[] {
  return checkRootFanout(tempRepo(files), dirs).map((v) => `${v.severity} ${v.key}`);
}

describe("root-fanout", () => {
  it("is quiet for fan-outs that a workspace declares", () => {
    expect(
      found(
        {
          "package.json": pkg({
            "test:slow": "yarn test:slow:ts && yarn test:slow:py",
            "test:slow:ts": fanout("test:slow"),
            "test:slow:py": "uv run pytest -m slow || test $? -eq 5",
            "test:e2e": fanout("test:e2e"),
          }),
          "packages/a/package.json": pkg({
            "test:slow": "SLOW_TESTS=1 vp test run --root ../.. packages/a/",
          }),
          "apps/site/package.json": pkg({ "test:e2e": "playwright test" }),
        },
        ["packages/a", "apps/site"],
      ),
    ).toEqual([]);
  });

  it("fails a fan-out that only the root declares, which would recurse", () => {
    expect(
      found(
        {
          "package.json": pkg({
            "test:e2e": fanout("test:e2e"),
            "test:slow": "yarn test:slow:ts",
            "test:slow:ts": fanout("test:slow"),
          }),
          "packages/a/package.json": pkg({}),
        },
        ["packages/a"],
      ),
    ).toEqual(["error script test:slow test:slow", "error script test:e2e test:e2e"]);
  });

  it("warns a root tier that runs a test runner itself", () => {
    expect(
      found({
        "package.json": pkg({
          "test:slow":
            "SLOW_TESTS=1 vp test run --passWithNoTests && (uv run pytest -m slow || test $? -eq 5)",
          "test:e2e": "playwright test",
        }),
      }),
    ).toEqual(["warning script test:slow runner", "warning script test:e2e runner"]);
  });

  it("accepts Python's marker run as the slow tier's fan-out", () => {
    expect(
      found({ "package.json": pkg({ "test:slow": "uv run pytest -m slow || test $? -eq 5" }) }),
    ).toEqual([]);
  });
});
