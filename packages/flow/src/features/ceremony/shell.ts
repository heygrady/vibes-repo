import { failingTests } from "@heygrady/git-hooks";
import { spawnSync, type SpawnSyncOptionsWithStringEncoding } from "node:child_process";

export interface ShellResult {
  readonly status: number;
  /** stdout and stderr together, for a failure message. */
  readonly output: string;
  /** It was stopped at its time limit. */
  readonly timedOut?: boolean;
}

/** Runs a command at the repo root. Injected so tests never run `yarn check` for real. */
/** Run a command in `root`; `env` adds to the shell's environment for this one call. */
export type Shell = (
  root: string,
  command: string,
  args: readonly string[],
  env?: NodeJS.ProcessEnv,
  /** Stop the command, and all it started, after this many milliseconds. */
  timeoutMs?: number,
) => ShellResult;

export const realShell =
  (env: NodeJS.ProcessEnv = process.env): Shell =>
  (root, command, args, extra, timeoutMs) => {
    const options: SpawnSyncOptionsWithStringEncoding & { detached?: boolean } = {
      cwd: root,
      env: extra ? { ...env, ...extra } : env,
      encoding: "utf8",
      // its own process group, so a stop at the limit reaches the test workers too
      ...(timeoutMs === undefined ? {} : { timeout: timeoutMs, detached: true }),
    };
    const done = spawnSync(command, args, options);
    const timedOut = (done.error as NodeJS.ErrnoException | undefined)?.code === "ETIMEDOUT";
    if (timedOut) killGroup(done.pid);
    return {
      status: done.status ?? 1,
      output: `${done.stdout ?? ""}${done.stderr ?? ""}${done.error ? done.error.message : ""}${
        done.signal ? `\n(killed by ${done.signal})` : ""
      }`,
      ...(timedOut ? { timedOut } : {}),
    };
  };

function killGroup(pid: number): void {
  try {
    process.kill(-pid, "SIGKILL");
  } catch {
    // the group ended with its leader
  }
}

/** Node's runtime warnings (`ExperimentalWarning` and its `--trace-warnings` hint): never the failure. */
const NODE_WARNING = /^(?:\(node:\d+\) \w*Warning: |\(Use `node --trace-warnings)/;

/**
 * The last lines of a command's output: what a refusal or a commit plan quotes. Node's warning
 * lines are left out: a test run's workers print them last, where they pushed the failing test out
 * of the quote (tecmo-super-bowl, 2026-12-10). A test run's failing tests lead (`failingTests`):
 * its end is often a duration table or another test's stderr (tecmo-super-bowl, 2026-12-15).
 */
export const tail = (text: string, lines = 15): string => {
  const failing = failingTests(text);
  const end = text
    .trim()
    .split("\n")
    .filter((line) => !NODE_WARNING.test(line))
    .slice(-lines)
    .join("\n");
  return failing.length > 0 ? `failing: ${failing.join(", ")}\n${end}` : end;
};
