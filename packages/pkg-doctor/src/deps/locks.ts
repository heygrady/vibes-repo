import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import type { Finding } from "../finding.ts";

/** One command's outcome: what a lock check needs from it. */
export interface RunResult {
  /** `undefined` when the command could not start (not installed). */
  readonly status: number | undefined;
  readonly output: string;
}

export type Runner = (command: string, args: readonly string[], cwd: string) => RunResult;

/** Run offline, with no progress bars, never prompting; a missing binary is `status: undefined`. */
export const runOffline: Runner = (command, args, cwd) => {
  const env: NodeJS.ProcessEnv = { ...process.env, YARN_ENABLE_NETWORK: "0", UV_OFFLINE: "1" };
  delete env.VIRTUAL_ENV;
  const r = spawnSync(command, args, { cwd, env, encoding: "utf8", timeout: 60_000 });
  if (r.error) return { status: undefined, output: String(r.error.message) };
  return { status: r.status ?? 1, output: `${r.stdout ?? ""}${r.stderr ?? ""}` };
};

const stale = (key: string, message: string): Finding => ({
  rule: "lock-stale",
  severity: "warning",
  path: ".",
  key,
  message,
  fixable: false,
});

/** Terminal colour codes (ESC [ ... m), which yarn prints even into a pipe. */
const COLOUR = new RegExp(`${String.fromCharCode(27)}\\[[\\d;]*m`, "g");

/** The first line of a tool's output that says what went wrong. */
function why(output: string, pattern: RegExp): string {
  const lines = output.split("\n").map((l) => l.replace(COLOUR, "").trim());
  return lines.find((l) => pattern.test(l)) ?? lines.find(Boolean) ?? "";
}

/**
 * `lock-stale`: a lock out of step with its manifests, checked offline in well under a second.
 * uv: `uv lock --check --offline` (a current lock validates with no network and an empty cache;
 * a stale one fails, offline or not). Yarn: `yarn install --immutable --mode=skip-build` with
 * the network off (a stale lock fails YN0028, or YN0080 when it would have to fetch metadata).
 * Each runs only where its lock exists; a tool that is not installed is skipped.
 */
export function checkLocks(root: string, run: Runner = runOffline): Finding[] {
  const out: Finding[] = [];
  if (existsSync(join(root, "uv.lock"))) {
    const r = run("uv", ["lock", "--check", "--offline", "--no-progress"], root);
    if (r.status !== undefined && r.status !== 0)
      out.push(
        stale(
          "lock uv",
          `uv.lock is out of date with the manifests (${why(r.output, /error|cause/i)}): run \`uv lock\` (online if it must) and commit it in the same change.`,
        ),
      );
  }
  if (existsSync(join(root, "yarn.lock"))) {
    const r = run("yarn", ["install", "--immutable", "--mode=skip-build"], root);
    if (r.status !== undefined && r.status !== 0)
      out.push(
        stale(
          "lock yarn",
          `yarn.lock is out of date with the manifests (${why(r.output, /YN0028|YN0080|YN0001|error/i)}): run \`yarn\` and commit the lock in the same change.`,
        ),
      );
  }
  return out;
}
