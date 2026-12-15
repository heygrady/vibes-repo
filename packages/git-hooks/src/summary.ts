import type { GateResult } from "./gates.ts";
import { failingTests } from "./failing-tests.ts";
import { slowestTests } from "./slow-tests.ts";

// oxlint-disable-next-line no-control-regex
const ANSI = /\u001B\[[0-9;]*[A-Za-z]/g;
const WARNING = /\b[1-9]\d* warning/i;
const PROBLEM = /\berror\b|\bfail|FAIL|×|✗|Traceback|AssertionError|^E\s/;
const NOT_A_PROBLEM = /\b0 error|no (warnings|errors)|0 failed/i;
const MAX_PROBLEM_LINES = 20;
const MAX_FAILING_TESTS = 10;
const CONTEXT = 3;

function lines(text: string): string[] {
  return text
    .replace(ANSI, "")
    .split("\n")
    .map((l) => l.trimEnd())
    .filter(Boolean);
}

/** The matching lines, each with the few lines after it (file names, the failing assert). */
function withContext(all: readonly string[], match: (line: string) => boolean): string[] {
  const keep = new Set<number>();
  all.forEach((line, i) => {
    if (!match(line)) return;
    for (let j = i; j <= Math.min(i + CONTEXT, all.length - 1); j++) keep.add(j);
  });
  return [...keep].toSorted((a, b) => a - b).map((i) => all[i] ?? "");
}

/**
 * A few lines per gate instead of its whole output: one status line, the warning counts on
 * success; on failure the failing tests the run names (`failingTests`), then the error lines (or
 * the tail), and where the full log is.
 */
export function summarize(r: GateResult): string[] {
  const time = `${r.seconds.toFixed(1)}s`;
  const all = lines(r.output);
  if (r.timedOut) {
    const slow = r.name === "test" ? slowestTests(r.log) : [];
    return [
      `✗ ${r.name}: over the time budget, stopped after ${time}. Run it yourself;`,
      `  speed up the slow tests (test-doctor skill, tiers). Log: ${r.log}`,
      ...(slow.length > 0 ? [`  slowest at the last plan: ${slow.join("; ")}`] : []),
    ];
  }
  if (r.ok) {
    const warnings = all.filter((l) => WARNING.test(l)).slice(0, 5);
    return [`✓ ${r.name} ${time}`, ...warnings.map((w) => `  ${w.trim()}`)];
  }
  const problems = withContext(all, (l) => PROBLEM.test(l) && !NOT_A_PROBLEM.test(l));
  const shown = (problems.length > 0 ? problems : all.slice(-15)).slice(0, MAX_PROBLEM_LINES);
  const more =
    problems.length > MAX_PROBLEM_LINES
      ? [`  ... ${problems.length - MAX_PROBLEM_LINES} more`]
      : [];
  const failing = failingTests(r.output);
  const named =
    failing.length > 0
      ? [
          `  failing: ${failing.slice(0, MAX_FAILING_TESTS).join(", ")}${
            failing.length > MAX_FAILING_TESTS
              ? ` and ${failing.length - MAX_FAILING_TESTS} more`
              : ""
          }`,
        ]
      : [];
  return [
    `✗ ${r.name} failed ${time}. Log: ${r.log}`,
    ...named,
    ...shown.map((l) => `  ${l.trim()}`),
    ...more,
  ];
}
