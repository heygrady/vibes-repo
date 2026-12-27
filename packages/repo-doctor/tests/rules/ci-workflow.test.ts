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

describe("checkCiWorkflow: release.yml's token", () => {
  const RELEASE = `name: Release
on:
  push:
    branches: [main]
    paths: ["**/CHANGELOG.md"]
  workflow_dispatch:
permissions:
  contents: write
  packages: write
jobs:
  release:
    steps:
      - uses: actions/checkout@v6
      - uses: astral-sh/setup-uv@v7
        with:
          enable-cache: false
      - run: yarn vibes-publish ci
        env:
          GH_TOKEN: \${{ secrets.GITHUB_TOKEN }}
`;
  const found = (release: string) =>
    checkCiWorkflow(repo({ "package.json": NO_BUILD, ".github/workflows/release.yml": release }));

  it("is quiet for a release.yml on GITHUB_TOKEN with contents: write", () => {
    expect(found(RELEASE)).toEqual([]);
  });

  it("flags a release.yml that still mints the release App's token", () => {
    const app = RELEASE.replace(
      "      - uses: actions/checkout@v6\n",
      "      - uses: actions/create-github-app-token@v3\n        id: app-token\n      - uses: actions/checkout@v6\n",
    );
    const [f, ...rest] = found(app);
    expect(rest).toEqual([]);
    expect(f).toMatchObject({
      rule: "ci-workflow",
      severity: "warning",
      key: "app-token",
      path: ".github/workflows/release.yml",
    });
    expect(f?.message).toContain("GITHUB_TOKEN");
    expect(f?.message).toContain("RELEASE_APP_KEY");
  });

  it("flags GITHUB_TOKEN without contents: write (the tags and Releases would fail)", () => {
    const readOnly = RELEASE.replace("contents: write", "contents: read");
    expect(found(readOnly).map((f) => [f.key, f.message.includes("contents: write")])).toEqual([
      ["app-token", true],
    ]);
    // A step that only names the App in a comment is not minting it.
    expect(
      found(RELEASE.replace("jobs:", "# actions/create-github-app-token@v3 was here\njobs:")),
    ).toEqual([]);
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

  it("respects publish.ciMode auto (forbids CHANGELOG path filter) and checks provenance id-token", () => {
    const autoVibes = JSON.stringify({
      ...JSON.parse(VIBES_JSON),
      publish: { strategy: "registry", ciMode: "auto", provenance: true },
    });
    const noPaths = RELEASE.replace(/\n\s+paths: .*/, "");
    expect(
      checkCiWorkflow(
        repo({
          "vibes.json": autoVibes,
          "package.json": NO_BUILD,
          ".github/workflows/release.yml": noPaths,
        }),
      ).map((f) => f.key),
    ).toEqual(["provenance-token"]);
    const withIdToken = noPaths.replace("packages: write", "packages: write\n  id-token: write");
    expect(
      checkCiWorkflow(
        repo({
          "vibes.json": autoVibes,
          "package.json": NO_BUILD,
          ".github/workflows/release.yml": withIdToken,
        }),
      ),
    ).toEqual([]);
    expect(
      checkCiWorkflow(
        repo({
          "vibes.json": autoVibes,
          "package.json": NO_BUILD,
          ".github/workflows/release.yml": RELEASE.replace(
            "packages: write",
            "packages: write\n  id-token: write",
          ),
        }),
      ).map((f) => f.key),
    ).toEqual(["release-paths"]);
  });

  it("asks nothing of a release.yml that does not run vibes-publish ci", () => {
    expect(found("name: Release\njobs:\n  r:\n    steps:\n      - run: npm publish\n")).toEqual([]);
  });

  it("flags a uv workspace whose Python tests run in full on a PR (py-changed)", () => {
    const uv = '[project]\nname = "ws"\n\n[tool.uv.workspace]\nmembers = ["packages/*"]\n';
    const files = {
      "package.json": NO_BUILD,
      "pyproject.toml": uv,
      "packages/a/pyproject.toml": '[project]\nname = "a"\n',
      "packages/a/tests/test_a.py": "def test_a(): pass\n",
    };
    expect(keys(repo({ ...files, ".github/workflows/ci.yml": WORKFLOW }))).toEqual(["py-changed"]);
    const changed = WORKFLOW.replace(
      "      - run: yarn test\n",
      "      - run: yarn test:py:changed --base HEAD^1\n",
    );
    expect(keys(repo({ ...files, ".github/workflows/ci.yml": changed }))).toEqual([]);
    const noUv = { "package.json": NO_BUILD, "pyproject.toml": '[project]\nname = "x"\n' };
    expect(keys(repo({ ...noUv, ".github/workflows/ci.yml": WORKFLOW }))).toEqual([]);
  });

  it("flags a uv git source on GitHub when ci.yml gives git no token (git-token)", () => {
    const pinned =
      '[project]\nname = "ws"\n\n[tool.uv.sources]\nvibes-test-impacted = { git = "https://github.com/heygrady/vibes-repo.git", tag = "test-impacted@0.1.0" }\n';
    const files = { "package.json": NO_BUILD, "pyproject.toml": pinned };
    const ci = WORKFLOW.replace(
      "      - run: yarn test\n",
      "      - run: uv sync --locked\n      - run: yarn test\n",
    );
    const found = checkCiWorkflow(repo({ ...files, ".github/workflows/ci.yml": ci }));
    expect(found.map((f) => f.key)).toEqual(["git-token"]);
    expect(found[0]?.message).toContain("heygrady/vibes-repo");
    expect(found[0]?.message).toContain("VIBES_REPO_GIT_TOKEN");
    const step =
      '      - run: git config --global url."https://x-access-token:${VIBES_REPO_GIT_TOKEN}@github.com/heygrady/".insteadOf "https://github.com/heygrady/"\n';
    const withToken = ci.replace("      - run: uv sync", `${step}      - run: uv sync`);
    expect(keys(repo({ ...files, ".github/workflows/ci.yml": withToken }))).toEqual([]);
  });

  it("is quiet on py-changed for a uv workspace with no Python tests (nothing to narrow)", () => {
    const uv = '[project]\nname = "ws"\n\n[tool.uv.workspace]\nmembers = []\n';
    const files = { "package.json": NO_BUILD, "pyproject.toml": uv };
    expect(keys(repo({ ...files, ".github/workflows/ci.yml": WORKFLOW }))).toEqual([]);
  });

  it("flags a lock with the CUDA stack or the agents' CLIs that CI installs in full (uv-install)", () => {
    const sync = WORKFLOW.replace(
      "      - run: yarn test\n",
      "      - run: uv sync --locked\n      - run: yarn test\n",
    );
    const cuda = 'name = "torch"\nversion = "2.13.0"\n\n[[package]]\nname = "nvidia-cublas"\n';
    const clis = '[[package]]\nname = "openai-codex-cli-bin"\n';
    const found = checkCiWorkflow(
      repo({ "package.json": BUILD, "uv.lock": cuda + clis, ".github/workflows/ci.yml": sync }),
    );
    expect(found.map((f) => f.key)).toEqual(["uv-install"]);
    expect(found[0]?.message).toMatch(/CUDA build of torch.*agents' CLIs/);
    const script = sync.replace("uv sync --locked", ".github/scripts/uv-sync-ci.sh");
    expect(
      keys(repo({ "package.json": BUILD, "uv.lock": cuda, ".github/workflows/ci.yml": script })),
    ).toEqual([]);
    expect(
      keys(
        repo({
          "package.json": BUILD,
          "uv.lock": 'name = "numpy"\n',
          ".github/workflows/ci.yml": sync,
        }),
      ),
    ).toEqual([]);
  });

  it("flags a PR-only ci.yml that caches its installs when nothing warms them on main (cache-warm)", () => {
    const cached = WORKFLOW.replace(
      "      - run: yarn test\n",
      "      - uses: actions/setup-node@v7\n        with:\n          cache: yarn\n      - run: yarn test\n",
    );
    const files = { "package.json": BUILD, ".github/workflows/ci.yml": cached };
    expect(keys(repo(files))).toEqual(["cache-warm"]);
    const setupNode = "      - uses: actions/setup-node@v7\n        with:\n          cache: yarn\n";
    const onMain = "on:\n  push:\n    branches: [main]\njobs:\n  j:\n    steps:\n";
    const warm = `name: Cache warm\n${onMain}${setupNode}      - run: yarn install --immutable\n`;
    expect(keys(repo({ ...files, ".github/workflows/cache-warm.yml": warm }))).toEqual([]);
    // A release.yml that installs Yarn with its cache warms Yarn: enough when ci.yml caches only that,
    const release = `name: Release\n${onMain}${setupNode}      - run: yarn install --immutable\n      - run: yarn release\n`;
    expect(keys(repo({ ...files, ".github/workflows/release.yml": release }))).toEqual([]);
    // but not when ci.yml caches uv too.
    const both = cached.replace(
      "      - run: yarn test\n",
      "      - uses: astral-sh/setup-uv@v10\n        with:\n          enable-cache: true\n      - run: yarn test\n",
    );
    const withUv = {
      ...files,
      ".github/workflows/ci.yml": both,
      ".github/workflows/release.yml": release,
    };
    expect(keys(repo(withUv))).toEqual(["cache-warm"]);
  });
});
