import { describe, expect, it } from "vite-plus/test";
import { failingTests, summarize } from "../src/index.ts";

// The shape of a red `yarn test` the commit pass saw (tecmo-super-bowl, 2026-12-15): the failure
// summary sits above a duration table and another test's stderr.
const PYTEST = [
  "tools/x/tests/test_refs.py::test_a FAILED",
  "=========================== short test summary info ============================",
  "FAILED tools/x/tests/test_refs.py::test_only_confident - AssertionError: assert [...]",
  "FAILED tools/x/tests/test_refs.py::test_even_split - AssertionError",
  "ERROR packages/y/tests/test_io.py::test_reads",
  "============================= slowest 10 durations =============================",
  "10.80s call     packages/z/tests/test_admission.py::test_native_argv",
  "stderr | tools/u/person_key_ledger_test.ts > writes the ledger",
  "error: ledger warning",
].join("\n");

const VITEST = [
  " \u001B[31mFAIL\u001B[39m  packages/a/src/thing.test.ts > thing > keeps the order",
  " FAIL  packages/b/tests/other.test.ts",
  "   × packages/a/src/thing.test.ts > thing > keeps the order 12ms",
  " Test Files  2 failed | 40 passed (42)",
].join("\n");

describe("failingTests", () => {
  it("names pytest's failed and errored tests once each, in order", () => {
    expect(failingTests(PYTEST)).toEqual([
      "tools/x/tests/test_refs.py::test_only_confident",
      "tools/x/tests/test_refs.py::test_even_split",
      "packages/y/tests/test_io.py::test_reads",
    ]);
  });

  it("names vitest's failed tests and files", () => {
    expect(failingTests(VITEST)).toEqual([
      "packages/a/src/thing.test.ts > thing > keeps the order",
      "packages/b/tests/other.test.ts",
    ]);
  });

  it("names nothing in a green run or a run that failed outside a test", () => {
    expect(failingTests(" Test Files  42 passed (42)\nerror: Formatting issues found")).toEqual([]);
  });
});

describe("summarize, a red test gate", () => {
  it("leads with the failing tests, ahead of other tests' stderr", () => {
    const lines = summarize({
      name: "test",
      ok: false,
      timedOut: false,
      seconds: 61,
      output: PYTEST,
      log: "/repo/.git/vibes-hooks/test.log",
    });
    expect(lines.slice(0, 2)).toEqual([
      "✗ test failed 61.0s. Log: /repo/.git/vibes-hooks/test.log",
      "  failing: tools/x/tests/test_refs.py::test_only_confident, tools/x/tests/test_refs.py::test_even_split, packages/y/tests/test_io.py::test_reads",
    ]);
  });
});
