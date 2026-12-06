import { describe, expect, it } from "vite-plus/test";
import { ghDoctor } from "../../src/gh/index.ts";
import { home, repo } from "../fixtures.ts";
import { json, recorded } from "./recorded.ts";

const VIBES = (prs: boolean) =>
  JSON.stringify({
    kind: "library",
    visibility: "private",
    publish: { strategy: "registry", ...(prs ? { prs: true } : {}) },
    environments: { local: {}, ci: {} },
  });

const CI =
  "on:\n  pull_request:\n  push:\n    branches: [main]\njobs:\n  check-test:\n    runs-on: ubuntu-latest\n";

const RELEASE_APP =
  "on:\n  push:\njobs:\n  release:\n    steps:\n      - uses: actions/create-github-app-token@v3\n      - run: yarn vibes-publish ci\n";

const github = () => repo({ "vibes.json": VIBES(true), ".github/workflows/ci.yml": CI });
const withApp = () =>
  repo({
    "vibes.json": VIBES(true),
    ".github/workflows/ci.yml": CI,
    ".github/workflows/release.yml": RELEASE_APP,
  });
const backup = () => repo({ "vibes.json": VIBES(false), ".github/workflows/ci.yml": CI });
const HOME = home({}, true);
const row = (root: string, overrides = {}) =>
  ghDoctor(recorded(overrides), root, "heygrady/demo", HOME).rows.find(
    (r) => r.check === "required checks",
  );

/** Ruleset 1 on main, requiring check-test. */
const REQUIRED = {
  "gh api repos/heygrady/demo/rulesets/1": json({
    id: 1,
    name: "main",
    enforcement: "active",
    conditions: { ref_name: { include: ["~DEFAULT_BRANCH"] } },
    rules: [
      { type: "deletion" },
      { type: "non_fast_forward" },
      {
        type: "required_status_checks",
        parameters: { required_status_checks: [{ context: "check-test" }] },
      },
    ],
  }),
};

describe("required checks", () => {
  it("wants check-test on main and warns while it is missing", () => {
    expect(row(withApp(), REQUIRED)).toMatchObject({
      status: "ok",
      detail: "main requires check-test",
    });
    const missing = row(withApp());
    expect(missing).toMatchObject({ status: "warn" });
    expect(missing?.detail).toContain("main does not require check-test");
    expect(missing?.fix).toBe("yarn repo-doctor gh protect --apply");
  });

  it("wants check-test in GitHub mode without the App token: the ceremony versions on its own PR", () => {
    expect(row(github(), REQUIRED)).toMatchObject({
      status: "ok",
      detail: "main requires check-test",
    });
    expect(row(github())).toMatchObject({ status: "warn" });
  });

  it("warns on a required check where a changesets/action version PR is opened with GITHUB_TOKEN", () => {
    const changesets = repo({
      "vibes.json": VIBES(true),
      ".github/workflows/ci.yml": CI,
      ".github/workflows/release.yml":
        "jobs:\n  r:\n    steps:\n      - uses: changesets/action@v1\n",
    });
    expect(row(changesets)).toMatchObject({ status: "ok" });
    const found = row(changesets, REQUIRED);
    expect(found).toMatchObject({ status: "warn" });
    expect(found?.detail).toContain("never run");
    expect(found?.fix).toContain("yarn repo-doctor gh protect --apply");
  });

  it("in backup mode, wants check-test (no version PR to block) and lists what is required", () => {
    expect(row(backup(), REQUIRED)).toMatchObject({
      status: "ok",
      detail: "main requires check-test",
    });
    expect(row(backup())).toMatchObject({ status: "warn" });
  });
});
