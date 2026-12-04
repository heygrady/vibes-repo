import { describe, expect, it } from "vite-plus/test";
import { checkCiWorkflow } from "../../src/rules/ci-workflow.ts";
import { repo, VIBES_JSON } from "../fixtures.ts";

const WORKFLOW = `name: CI
jobs:
  check-test:
    steps:
      - uses: actions/checkout@v6
        with:
          fetch-depth: 0
      - run: yarn test
      - run: yarn build
      - run: yarn vibes-publish status --markdown >> "$GITHUB_STEP_SUMMARY"
`;
const BUILD = JSON.stringify({ name: "demo", scripts: { build: "vp run build" } });
const NO_BUILD = JSON.stringify({ name: "demo", scripts: { test: "vp test" } });
const keys = (root: string) => checkCiWorkflow(root).map((f) => f.key);
const without = (re: RegExp) =>
  WORKFLOW.split("\n")
    .filter((l) => !re.test(l))
    .join("\n");

describe("checkCiWorkflow", () => {
  it("is quiet for a full ci.yml, and for a repo with none", () => {
    expect(keys(repo({ "package.json": BUILD, ".github/workflows/ci.yml": WORKFLOW }))).toEqual([]);
    expect(keys(repo({ "package.json": BUILD }))).toEqual([]);
  });

  it("flags a missing build step only when the root has a build script", () => {
    const ci = without(/yarn build/);
    const found = checkCiWorkflow(repo({ "package.json": BUILD, ".github/workflows/ci.yml": ci }));
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ rule: "ci-workflow", severity: "warning", key: "build" });
    expect(found[0]?.message).toContain("yarn build");
    expect(keys(repo({ "package.json": NO_BUILD, ".github/workflows/ci.yml": ci }))).toEqual([]);
  });

  it("does not count a build named only in a comment", () => {
    const ci = without(/yarn build/).replace("name: CI", "name: CI\n# yarn build runs later");
    expect(keys(repo({ "package.json": BUILD, ".github/workflows/ci.yml": ci }))).toEqual([
      "build",
    ]);
  });

  it("flags a missing summary step and a shallow checkout when the repo versions", () => {
    const ci = without(/vibes-publish status|fetch-depth/);
    expect(keys(repo({ "package.json": NO_BUILD, ".github/workflows/ci.yml": ci }))).toEqual([
      "summary",
      "fetch-depth",
    ]);
  });

  it("asks nothing of the summary when publish.strategy is none or there is no vibes.json", () => {
    const ci = without(/vibes-publish status|fetch-depth/);
    const none = JSON.stringify({ ...JSON.parse(VIBES_JSON), publish: { strategy: "none" } });
    expect(
      keys(repo({ "vibes.json": none, "package.json": NO_BUILD, ".github/workflows/ci.yml": ci })),
    ).toEqual([]);
    expect(
      keys(repo({ "vibes.json": null, "package.json": NO_BUILD, ".github/workflows/ci.yml": ci })),
    ).toEqual([]);
  });
});
