import childProcess from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { join } from "node:path";

/**
 * The process guard: a fast test starts no real child process (docs/test-live-data-vitest.md).
 * On whenever the setup file is wired; `process_guard = false` in `[tool.pytest.ini_options]` (or
 * `provide`) or `VIBES_TEST_PROCESS_GUARD=0` turns just this part off. Python's twin is
 * `vibes_test_live_data.processes`.
 */
export const PROCESS_SWITCH = "process_guard";
export const PROCESS_BASELINE = "process_baseline";
export const PROCESS_ENV = "VIBES_TEST_PROCESS_GUARD";
const OFF = new Set(["0", "false", "no", "off"]);
const TABLE = "[tool.pytest.ini_options]";

/** The `node:child_process` functions that start a process (each `*Sync` too, but `fork`). */
export const SPAWNERS = [
  "spawn",
  "spawnSync",
  "exec",
  "execSync",
  "execFile",
  "execFileSync",
  "fork",
] as const;

export interface ProcessSettings {
  on: boolean;
  baseline?: string;
}

/** The switch and the baseline: env first, then the pyproject table, then the Vitest `provide`. */
export function readProcessSettings(
  root: string,
  provided: { on?: unknown; baseline?: unknown } = {},
  env: NodeJS.ProcessEnv = process.env,
): ProcessSettings {
  const fromToml = readTable(join(root, "pyproject.toml"));
  let on = fromToml.on ?? true;
  if (provided.on !== undefined) {
    if (typeof provided.on !== "boolean")
      throw new Error(`processes: provide.${PROCESS_SWITCH} must be a boolean`);
    on = provided.on;
  }
  if (OFF.has((env[PROCESS_ENV] ?? "").trim().toLowerCase())) on = false;
  const baseline = fromToml.baseline ?? provided.baseline;
  if (baseline !== undefined && typeof baseline !== "string")
    throw new Error(`processes: provide.${PROCESS_BASELINE} must be a string`);
  return { on, baseline };
}

/** `process_guard` (a TOML bool) and `process_baseline` (a string) from the pytest table. */
export function parseProcessTable(text: string): { on?: boolean; baseline?: string } {
  const out: { on?: boolean; baseline?: string } = {};
  let inTable = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (line.startsWith("[")) {
      inTable = line.replace(/\s+/g, "") === TABLE.replace(/\s+/g, "");
      continue;
    }
    if (!inTable) continue;
    const match = /^([A-Za-z0-9_-]+)\s*=\s*(.*?)\s*(?:#.*)?$/.exec(line);
    if (!match) continue;
    const [, key, value] = match as unknown as [string, string, string];
    if (key === PROCESS_SWITCH) {
      if (value !== "true" && value !== "false")
        throw new Error(`processes: ${PROCESS_SWITCH} must be true or false`);
      out.on = value === "true";
    } else if (key === PROCESS_BASELINE) {
      const m = /^"((?:[^"\\]|\\.)*)"$|^'([^']*)'$/.exec(value);
      if (!m) throw new Error(`processes: ${PROCESS_BASELINE} must be one string`);
      out.baseline = m[1] !== undefined ? (JSON.parse(`"${m[1]}"`) as string) : m[2];
    }
  }
  return out;
}

function readTable(path: string): { on?: boolean; baseline?: string } {
  return existsSync(path) ? parseProcessTable(readFileSync(path, "utf8")) : {};
}

/** The baseline, the running test and what it started (Python's `ProcessGuard`). */
export class ProcessGuard {
  readonly baseline: ReadonlySet<string>;
  test: string | undefined;
  hits: string[] = [];
  recording = false;
  readonly baselinedSeen = new Set<string>();
  readonly baselinedSpawned = new Set<string>();

  constructor(baseline: ReadonlySet<string> = new Set()) {
    this.baseline = baseline;
  }

  /** Called by every wrapped spawner before it runs: throws, and remembers, during a test. */
  check(how: string): void {
    if (this.test === undefined) return;
    if (this.recording) {
      this.baselinedSpawned.add(this.test);
      return;
    }
    const message =
      `${this.test} started a process: ${how}. A fast test starts no real process: inject the ` +
      `runner or spawner and pass a fake, or make it a command; a test that truly needs one is ` +
      `in the slow tier.`;
    this.hits.push(message); // reported at teardown too, in case the code swallows the error
    throw new ProcessError(message);
  }

  begin(test: string): void {
    this.test = test;
    this.hits = [];
    this.recording = this.baseline.has(test);
    if (this.recording) this.baselinedSeen.add(test);
  }

  end(): string[] {
    const hits = this.hits;
    this.test = undefined;
    this.recording = false;
    this.hits = [];
    return hits;
  }

  fixed(): string[] {
    return [...this.baselinedSeen].filter((t) => !this.baselinedSpawned.has(t)).sort();
  }
}

export class ProcessError extends Error {
  override name = "ProcessError";
}

const INSTALLED = Symbol.for("@heygrady/test-live-data-vitest/processes");

/**
 * Wrap the spawners of `node:child_process`, then `syncBuiltinESMExports` so named ES imports see
 * the wrappers too. Once per worker; a second call only swaps the check.
 */
export function installProcesses(check: (how: string) => void): void {
  const state = globalThis as { [INSTALLED]?: { check: (how: string) => void } };
  if (state[INSTALLED]) {
    state[INSTALLED].check = check;
    return;
  }
  const holder = { check };
  state[INSTALLED] = holder;
  const target = childProcess as unknown as Record<string, unknown>;
  for (const name of SPAWNERS) {
    const original = target[name];
    if (typeof original !== "function") continue;
    const guarded = function (this: unknown, ...args: unknown[]) {
      holder.check(`child_process.${name}(${describe(args[0])})`);
      return (original as (...a: unknown[]) => unknown).apply(this, args);
    };
    // Keep what hangs off the original: exec's and execFile's promisify.custom.
    for (const key of Reflect.ownKeys(original)) {
      if (key === "length" || key === "name" || key === "prototype") continue;
      Object.defineProperty(guarded, key, Object.getOwnPropertyDescriptor(original, key)!);
    }
    Object.defineProperty(guarded, "name", { value: name });
    target[name] = guarded;
  }
  syncBuiltinESMExports();
}

function describe(command: unknown): string {
  const text = JSON.stringify(typeof command === "string" ? command : String(command));
  return text.length <= 120 ? text : `${text.slice(0, 117)}..."`;
}
