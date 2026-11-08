import { spawnSync } from "node:child_process";

/** What a program printed and how it ended; `status` is 0 for ok. */
export interface RunResult {
  readonly status: number;
  readonly stdout: string;
  readonly stderr: string;
}

/**
 * The one door to the outside: `gh` and `yarn` run through it, so tests hand in recorded
 * responses instead of touching the network. Read-only calls only.
 */
export type Runner = (command: "gh" | "yarn", args: readonly string[]) => RunResult;

export const spawnRunner: Runner = (command, args) => {
  const done = spawnSync(command, [...args], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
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
