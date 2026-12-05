import { describe, expect, it } from "vite-plus/test";
import { recordSlowTests, summarize, type GateResult } from "../src/index.ts";
import { gitPath } from "../src/git.ts";
import { tempRepo } from "./fixtures.ts";

const result = (output: string, ok = false): GateResult => ({
  name: "check",
  ok,
  timedOut: false,
  seconds: 0.9,
  output,
  log: "/repo/.git/vibes-hooks/check.log",
});

describe("summarize", () => {
  it("shows each error line with the lines after it, such as file names", () => {
    const out =
      "pass: lint\nerror: Formatting issues found\nAGENTS.md (2ms)\npackage.json (1ms)\n\nFound 2\nlater\n";
    expect(summarize(result(out))).toEqual([
      "✗ check failed 0.9s. Log: /repo/.git/vibes-hooks/check.log",
      "  error: Formatting issues found",
      "  AGENTS.md (2ms)",
      "  package.json (1ms)",
      "  Found 2",
    ]);
  });

  it("keeps only the warning counts when green", () => {
    const out = "Found no warnings\ncode rules: 0 error(s), 14 warning(s).\nok\n";
    expect(summarize(result(out, true))).toEqual([
      "✓ check 0.9s",
      "  code rules: 0 error(s), 14 warning(s).",
    ]);
  });

  it("names the three slowest tests, cut short, when the test gate runs over its budget", () => {
    const root = tempRepo();
    const long = `packages/x/tests/a.test.ts > ${"a long test name ".repeat(8)}: 4.0 s`;
    recordSlowTests(root, [
      long,
      "b.test.ts > b: 2.0 s",
      "c.test.ts > c: 1.5 s",
      "d.test.ts > d: 1.1 s",
    ]);
    const timedOut = (name: string): GateResult => ({
      ...result("", false),
      name,
      timedOut: true,
      log: gitPath(root, `vibes-hooks/${name}.log`),
    });
    const lines = summarize(timedOut("test"));
    expect(lines).toHaveLength(3);
    const slowest = lines[2]!;
    expect(slowest).toMatch(
      /^ {2}slowest at the last plan: packages\/x\/tests\/a\.test\.ts > .*\.\.\.; b\.test\.ts > b: 2\.0 s; c\.test\.ts > c: 1\.5 s$/,
    );
    expect(slowest).not.toContain("d.test.ts");
    expect(summarize(timedOut("check"))).toHaveLength(2);
  });
});
