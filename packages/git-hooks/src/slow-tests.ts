import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { gitPath } from "./git.ts";

const FILE = "slow-tests.json";
const SHOWN = 3;
const WIDTH = 90;

/**
 * Remember the slow tests a timed test run measured (`vibes-flow commit --plan`: "<test>: 1.4 s",
 * slowest first), beside the gates' logs, so a gate that later runs over its budget can name
 * them. The killed run itself writes no per-test report.
 */
export function recordSlowTests(root: string, lines: readonly string[]): void {
  try {
    writeFileSync(gitPath(root, `vibes-hooks/${FILE}`), JSON.stringify(lines));
  } catch {
    // never fails a plan
  }
}

/** The slowest few recorded for the repo whose gate logged to `log`, each cut to one short line. */
export function slowestTests(log: string): string[] {
  try {
    const lines = JSON.parse(readFileSync(join(dirname(log), FILE), "utf8")) as string[];
    return lines.slice(0, SHOWN).map((l) => (l.length > WIDTH ? `${l.slice(0, WIDTH - 3)}...` : l));
  } catch {
    return [];
  }
}
