import { relative } from "node:path";
import { readBaseline, readDeclaration, rootPrefixes } from "./declaration.ts";
import { Guard } from "./guard.ts";
import { install } from "./patch.ts";
import { installProcesses, ProcessGuard, readProcessSettings } from "./processes.ts";

/** The part of a Vitest task the guard reads (a `ctx.task` in a hook). */
export interface TaskLike {
  name: string;
  tags?: string[];
  suite?: { name: string; suite?: unknown } | undefined;
  file: { filepath: string; projectName?: string };
  result?: { errors?: unknown[] } | undefined;
}

export const LIVE_DATA = "live_data";
export const SLOW = "slow";
/** The slow tier's file names in the vibes repos: `*.slow_test.ts` (tecmo) and `*.slow.test.ts`. */
const SLOW_FILE = /\.slow[._]test\.[cm]?[jt]sx?$/;

/** The id a baseline line names: the file from the repo root, then the suites and the test. */
export function testId(root: string, task: TaskLike): string {
  const names = [task.name];
  // The file is a suite too (the outermost); its name is not part of the id.
  for (let s = task.suite as { name: string; suite?: unknown } | undefined; s;) {
    if ((s as unknown) === task.file) break;
    if (s.name) names.unshift(s.name);
    s = s.suite as typeof s | undefined;
  }
  return [relative(root, task.file.filepath), ...names].join(" > ");
}

/** In the slow tier: a slow tier file name, a project named `slow`, or a `slow` tag. */
export function isSlow(task: TaskLike): boolean {
  return (
    SLOW_FILE.test(task.file.filepath) ||
    task.file.projectName === SLOW ||
    (task.tags ?? []).includes(SLOW)
  );
}

export interface Session<G = Guard> {
  guard: G;
  begin(task: TaskLike): void;
  end(task: TaskLike): void;
  fixedLines(): string[];
}

/**
 * Read the repo's declaration and, when it names roots, wrap the filesystem and return the hooks'
 * logic; undefined (and nothing wrapped) when the repo declares none.
 */
export function startGuard(
  root: string,
  provided: { roots?: unknown; baseline?: unknown } = {},
): Session | undefined {
  const declaration = readDeclaration(root, provided);
  if (!declaration || declaration.roots.length === 0) return undefined;
  const guard = new Guard(
    rootPrefixes(root, declaration.roots),
    readBaseline(root, declaration.baseline),
  );
  install((path, how) => guard.check(path, how));
  return {
    guard,
    begin(task) {
      const live = (task.tags ?? []).includes(LIVE_DATA);
      if (live && !isSlow(task))
        throw new Error(
          `${testId(root, task)}: live_data is only allowed in the slow tier (a *.slow_test.ts ` +
            `or *.slow.test.ts file, the slow project, or a slow tag)`,
        );
      if (!live) guard.begin(testId(root, task));
    },
    end(task) {
      if (guard.test === undefined) return;
      const hits = guard.end();
      // A test that already failed (on the guard's error or another) is not failed twice; one
      // that passed although it touched live data swallowed the guard's error.
      if (hits.length > 0 && !(task.result?.errors?.length ?? 0))
        throw new Error(`live data touched (the error was swallowed): ${hits[0]}`);
    },
    fixedLines() {
      const fixed = guard.fixed();
      if (fixed.length === 0) return [];
      return [
        `live data: ${fixed.length} baselined test(s) no longer touch it`,
        ...fixed.map((id) => `  remove from ${declaration.baseline}: ${id}`),
      ];
    },
  };
}

/**
 * The process guard's hooks: on unless the repo or the environment switches it off. A test in
 * the slow tier is exempt (the slow tier is the skip tier, burning down).
 */
export function startProcessGuard(
  root: string,
  provided: { on?: unknown; baseline?: unknown } = {},
  env: NodeJS.ProcessEnv = process.env,
): Session<ProcessGuard> | undefined {
  const settings = readProcessSettings(root, provided, env);
  if (!settings.on) return undefined;
  const guard = new ProcessGuard(readBaseline(root, settings.baseline));
  installProcesses((how) => guard.check(how));
  return {
    guard,
    begin(task) {
      if (!isSlow(task)) guard.begin(testId(root, task));
    },
    end(task) {
      if (guard.test === undefined) return;
      const hits = guard.end();
      if (hits.length > 0 && !(task.result?.errors?.length ?? 0))
        throw new Error(`process started (the error was swallowed): ${hits[0]}`);
    },
    fixedLines() {
      const fixed = guard.fixed();
      if (fixed.length === 0) return [];
      return [
        `processes: ${fixed.length} baselined test(s) no longer start one`,
        ...fixed.map((id) => `  remove from ${settings.baseline}: ${id}`),
      ];
    },
  };
}
