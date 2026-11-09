import { isAbsolute, relative } from "node:path";

/** A fast-tier test at or over this is named in the plan (test-doctor skill: well under a second). */
export const SLOW_MS = 1000;

/**
 * Where the root `vite.config.ts` writes vitest's JSON report when the plan asks (a `json`
 * reporter beside the usual one). Under an agent vitest prints no passing test, so its own
 * report is the one place per-test durations are.
 */
export const REPORT_ENV = "VIBES_TEST_REPORT";

export interface SlowTest {
  readonly test: string;
  readonly ms: number;
}

/** The test gate's environment: pytest prints durations of a second or more; vitest writes `report`. */
export function durationEnv(env: NodeJS.ProcessEnv, report: string): NodeJS.ProcessEnv {
  const durations = "--durations=0 --durations-min=1.0";
  const addopts = env.PYTEST_ADDOPTS ? `${env.PYTEST_ADDOPTS} ${durations}` : durations;
  return { ...env, PYTEST_ADDOPTS: addopts, [REPORT_ENV]: report };
}

const PYTEST_LINE = /^\s*(\d+(?:\.\d+)?)s\s+(?:call|setup|teardown)\s+(\S.*?)\s*$/;

/** pytest's `--durations` lines, phases summed per test, those at or over `ms`. */
export function pytestSlow(output: string, ms = SLOW_MS): SlowTest[] {
  const sums = new Map<string, number>();
  for (const line of output.split("\n")) {
    const m = PYTEST_LINE.exec(line);
    if (m) sums.set(m[2]!, (sums.get(m[2]!) ?? 0) + Number(m[1]) * 1000);
  }
  return [...sums].map(([test, t]) => ({ test, ms: Math.round(t) })).filter((s) => s.ms >= ms);
}

interface VitestJson {
  readonly testResults?: readonly {
    readonly name: string;
    readonly assertionResults?: readonly {
      readonly fullName: string;
      readonly duration?: number | null;
    }[];
  }[];
}

/** vitest's JSON report: each test at or over `ms`, as `<repo path> > <full name>`. */
export function vitestSlow(report: unknown, root: string, ms = SLOW_MS): SlowTest[] {
  const out: SlowTest[] = [];
  for (const file of (report as VitestJson).testResults ?? []) {
    const path = isAbsolute(file.name) ? relative(root, file.name) : file.name;
    for (const t of file.assertionResults ?? [])
      if ((t.duration ?? 0) >= ms)
        out.push({ test: `${path} > ${t.fullName}`, ms: Math.round(t.duration!) });
  }
  return out;
}

/** The plan's lines, slowest first: `<test>: 1.4 s`. */
export const slowLines = (tests: readonly SlowTest[]): string[] =>
  tests.toSorted((a, b) => b.ms - a.ms).map((s) => `${s.test}: ${(s.ms / 1000).toFixed(1)} s`);
