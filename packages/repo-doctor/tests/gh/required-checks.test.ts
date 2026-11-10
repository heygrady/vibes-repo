import { describe, expect, it } from "vite-plus/test";
import { ghDoctor } from "../../src/gh/index.ts";
import { home, repo } from "../fixtures.ts";
import { json, recorded } from "./recorded.ts";

const VIBES = JSON.stringify({
  kind: "library",
  visibility: "private",
  publish: { strategy: "registry", prs: true },
  environments: { local: {}, ci: {} },
});

const CI =
  "on:\n  pull_request:\n  push:\n    branches: [main]\njobs:\n  check-test:\n    runs-on: ubuntu-latest\n";

/** A GitHub-mode repo that versions in its branch: a CI workflow on PRs, no version PR. */
const inBranch = () => repo({ "vibes.json": VIBES, ".github/workflows/ci.yml": CI });
const HOME = home({}, true);
const row = (root: string, overrides = {}) =>
  ghDoctor(recorded(overrides), root, "heygrady/demo", HOME).rows.find(
    (r) => r.check === "required checks",
  );

describe("required checks, in a repo that versions in-branch", () => {
  it("wants the CI check required in a repo that versions in-branch, and names a missing one", () => {
    const missing = row(inBranch());
    expect(missing).toMatchObject({ status: "warn", fix: "yarn repo-doctor gh protect --apply" });
    expect(missing?.detail).toContain("want check-test");
    const required = {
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
    expect(row(inBranch(), required)).toMatchObject({
      status: "ok",
      detail: "main requires check-test: auto-merge waits for green",
    });
  });
});
