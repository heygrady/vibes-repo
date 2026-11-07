import { describe, expect, it } from "vite-plus/test";
import { summarize, type GateResult } from "../src/index.ts";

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
});
