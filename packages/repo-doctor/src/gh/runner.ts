import { spawnSync } from "node:child_process";

/** What a program printed and how it ended; `status` is 0 for ok. */
export interface RunResult {
  readonly status: number;
  readonly stdout: string;
  readonly stderr: string;
}

/**
 * The one door to the outside: `gh` and `yarn` run through it, so tests hand in recorded
 * responses instead of touching the network. Read-only calls, except the secrets bin's
 * `gh secret set` (`--apply`), whose value goes through `input`.
 */
export type Runner = (
  command: "gh" | "yarn" | "security",
  args: readonly string[],
  /** Text written to the program's stdin (the secrets bin pipes a value this way, never argv). */
  input?: string,
) => RunResult;

export const spawnRunner: Runner = (command, args, input) => {
  const done = spawnSync(command, [...args], {
    encoding: "utf8",
    input,
    stdio: [input === undefined ? "ignore" : "pipe", "pipe", "pipe"],
  });
  return {
    status: done.status ?? 1,
    stdout: done.stdout ?? "",
    stderr: done.error ? done.error.message : (done.stderr ?? ""),
  };
};

/** The JSON a `gh api` call printed, or undefined when it failed or printed something else. */
export function ghJson<T>(run: Runner, args: readonly string[]): T | undefined {
  const done = run("gh", args);
  if (done.status !== 0) return undefined;
  try {
    return JSON.parse(done.stdout) as T;
  } catch {
    return undefined;
  }
}
