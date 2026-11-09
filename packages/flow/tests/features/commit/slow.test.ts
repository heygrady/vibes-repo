import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vite-plus/test";
import type { Shell } from "../../../src/features/ceremony/shell.ts";
import { makePlan } from "../../../src/features/commit/plan.ts";
import {
  durationEnv,
  pytestSlow,
  REPORT_ENV,
  vitestSlow,
} from "../../../src/features/commit/slow.ts";
import { tempRepo } from "../../fixtures.ts";

beforeAll(() => {
  tempRepo.warm();
});

const PYTEST = `
============================= slowest durations ==============================
2.31s call     packages/a/tests/test_x.py::test_big
1.00s setup    packages/a/tests/test_x.py::test_big
1.40s call     packages/b/tests/test_y.py::test_net[case-1]

(7 durations < 1s hidden.  Use -vv to show these durations.)
============================== 10 passed in 4.90s ==============================
`;

function vitestReport(root: string) {
  return {
    testResults: [
      {
        name: join(root, "packages/c/tests/z.test.ts"),
        assertionResults: [
          { fullName: "z builds the tree", duration: 1250.4 },
          { fullName: "z is quick", duration: 12 },
          { fullName: "z was skipped", duration: null },
        ],
      },
    ],
  };
}

describe("slow tests", () => {
  it("reads pytest's durations at or over a second, one line per test with its phases summed", () => {
    expect(pytestSlow(PYTEST)).toEqual([
      { test: "packages/a/tests/test_x.py::test_big", ms: 3310 },
      { test: "packages/b/tests/test_y.py::test_net[case-1]", ms: 1400 },
    ]);
    expect(pytestSlow("10 passed in 0.04s")).toEqual([]);
  });

  it("reads vitest's JSON report: tests over a second, named by repo path and full name", () => {
    expect(vitestSlow(vitestReport("/r"), "/r")).toEqual([
      { test: "packages/c/tests/z.test.ts > z builds the tree", ms: 1250 },
    ]);
    expect(vitestSlow({}, "/r")).toEqual([]);
  });

  it("asks both runners for durations, keeping the caller's pytest options", () => {
    const env = durationEnv({ PYTEST_ADDOPTS: "-x" }, "/tmp/r.json");
    expect(env.PYTEST_ADDOPTS).toBe("-x --durations=0 --durations-min=1.0");
    expect(env[REPORT_ENV]).toBe("/tmp/r.json");
  });

  it("the plan names each test over a second from the test gate, slowest first; a warning, not red", () => {
    const { root } = tempRepo();
    const shell: Shell = (_r, _c, args, env) => {
      if (args[0] !== "test") return { status: 0, output: "" };
      writeFileSync(env![REPORT_ENV]!, JSON.stringify(vitestReport(root)));
      return { status: 0, output: PYTEST };
    };
    const plan = makePlan(root, { shell });
    expect(plan.gates.every((g) => g.ok)).toBe(true);
    expect(plan.slow).toEqual([
      "packages/a/tests/test_x.py::test_big: 3.3 s",
      "packages/b/tests/test_y.py::test_net[case-1]: 1.4 s",
      "packages/c/tests/z.test.ts > z builds the tree: 1.3 s",
    ]);
  });
});
