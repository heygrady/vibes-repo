import { spawnSync } from "node:child_process";

export interface ShellResult {
  readonly status: number;
  /** stdout and stderr together, for a failure message. */
  readonly output: string;
}

/** Runs a command at the repo root. Injected so tests never run `yarn check` for real. */
export type Shell = (root: string, command: string, args: readonly string[]) => ShellResult;

export const realShell =
  (env: NodeJS.ProcessEnv = process.env): Shell =>
  (root, command, args) => {
    const done = spawnSync(command, args, { cwd: root, env, encoding: "utf8" });
    return {
      status: done.status ?? 1,
      output: `${done.stdout ?? ""}${done.stderr ?? ""}${done.error ? done.error.message : ""}`,
    };
  };

/** The last lines of a command's output: what a refusal quotes. */
export const tail = (text: string, lines = 15): string =>
  text.trim().split("\n").slice(-lines).join("\n");
