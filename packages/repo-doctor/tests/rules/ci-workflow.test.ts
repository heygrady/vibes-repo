import { describe, expect, it } from "vite-plus/test";
import { checkCiWorkflow } from "../../src/rules/ci-workflow.ts";
import { repo, VIBES_JSON } from "../fixtures.ts";

const WORKFLOW = `name: CI
on:
  pull_request:
  workflow_dispatch:
jobs:
  check-test:
    timeout-minutes: 10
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

  it("flags CI on a push to main and a job with no timeout", () => {
    const ci = WORKFLOW.replace("  workflow_dispatch:", "  push:\n    branches: [main]").replace(
      /\n\s+timeout-minutes: 10/,
      "",
    );
    const found = checkCiWorkflow(repo({ "package.json": BUILD, ".github/workflows/ci.yml": ci }));
    expect(found.map((f) => f.key)).toEqual(["pr-only", "timeout"]);
    expect(found[0]?.message).toContain("pull_request");
    // A step named push (a git push in a run line) is not a trigger.
    const step = `${WORKFLOW}      - run: git push origin HEAD\n`;
    expect(keys(repo({ "package.json": BUILD, ".github/workflows/ci.yml": step }))).toEqual([]);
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

describe("checkCiWorkflow: release.yml's App token", () => {
  const RELEASE = `name: Release
on:
  push:
    branches: [main]
    paths: ["**/CHANGELOG.md"]
  workflow_dispatch:
jobs:
  release:
    steps:
      - uses: actions/create-github-app-token@v3
        id: app-token
        with:
          app-id: \${{ vars.RELEASE_APP_ID }}
          private-key: \${{ secrets.RELEASE_APP_KEY }}
      - uses: actions/checkout@v6
        with:
          token: \${{ steps.app-token.outputs.token }}
      - uses: astral-sh/setup-uv@v7
        with:
          enable-cache: false
      - run: yarn vibes-publish ci
        env:
          GH_TOKEN: \${{ steps.app-token.outputs.token }}
`;
  const found = (release: string) =>
    checkCiWorkflow(repo({ "package.json": NO_BUILD, ".github/workflows/release.yml": release }));

  it("is quiet for a release.yml that mints the token and uses it for the pushes and gh", () => {
    expect(found(RELEASE)).toEqual([]);
  });

  it("flags a release.yml that opens the version PR with GITHUB_TOKEN", () => {
    const plain = `name: Release
on:
  push:
    paths: ["**/CHANGELOG.md"]
env:
  GH_TOKEN: \${{ secrets.GITHUB_TOKEN }}
jobs:
  release:
    steps:
      # actions/create-github-app-token@v3 is only named here
      - uses: actions/checkout@v6
      - run: yarn vibes-publish ci
`;
    const [f, ...rest] = found(plain);
    expect(rest).toEqual([]);
    expect(f).toMatchObject({
      rule: "ci-workflow",
      severity: "warning",
      key: "app-token",
      path: ".github/workflows/release.yml",
    });
    expect(f?.message).toContain("GITHUB_TOKEN");
    expect(f?.message).toContain("RELEASE_APP_ID");
    expect(f?.message).toContain("RELEASE_APP_KEY");
  });

  it("flags a token that is minted but not handed to checkout or gh", () => {
    const noGh = RELEASE.replace(/GH_TOKEN: .*/, "GH_TOKEN: ${{ secrets.GITHUB_TOKEN }}");
    expect(found(noGh)[0]?.message).toMatch(/but GH_TOKEN is not it/);
    const neither = noGh.replace(/ {10}token: .*\n/, "");
    expect(found(neither)[0]?.message).toMatch(/but checkout's token and GH_TOKEN are not it/);
  });

  it("flags a release.yml that runs on every push to main, and one that saves a uv cache", () => {
    const every = RELEASE.replace(/\n\s+paths: .*/, "").replace(
      "enable-cache: false",
      "enable-cache: true",
    );
    const got = found(every);
    expect(got.map((f) => f.key)).toEqual(["release-paths", "uv-cache"]);
    expect(got[0]?.message).toContain("CHANGELOG.md");
    // setup-uv's default caches on GitHub's runners: no `with` is flagged too.
    expect(
      found(RELEASE.replace(/\n\s+with:\n\s+enable-cache: false/, "")).map((f) => f.key),
    ).toEqual(["uv-cache"]);
  });

  it("asks nothing of a release.yml that does not run vibes-publish ci", () => {
    expect(found("name: Release\njobs:\n  r:\n    steps:\n      - run: npm publish\n")).toEqual([]);
  });
});
