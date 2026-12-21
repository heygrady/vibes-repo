import { spawn } from "node:child_process";
import { writeFileSync } from "node:fs";
import type { Gate } from "./config.ts";
import { gitPath } from "./git.ts";

export interface GateResult {
  readonly name: string;
  readonly ok: boolean;
  readonly timedOut: boolean;
  readonly seconds: number;
  /** Full output, also written to `log`. */
  readonly output: string;
  readonly log: string;
}

/** What git exports to a hook to name the repo at work (`git rev-parse --local-env-vars`). */
const HOOK_GIT = [
  "GIT_DIR",
  "GIT_COMMON_DIR",
  "GIT_WORK_TREE",
  "GIT_IMPLICIT_WORK_TREE",
  "GIT_INDEX_FILE",
  "GIT_PREFIX",
  "GIT_OBJECT_DIRECTORY",
  "GIT_ALTERNATE_OBJECT_DIRECTORIES",
];

/**
 * The environment without git's hook variables. A commit in a linked worktree exports `GIT_DIR`, and
 * a gate that keeps it sends every test's temp-repo `git init` and `git commit` into the real
 * repository: on 2026-12-21 that set `core.bare = true` in two repos and added a stray commit. A gate
 * finds the repo from its cwd, and checks the working tree, not the commit's index.
 */
export function withoutHookGit(env: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const kept = { ...env };
  for (const name of HOOK_GIT) delete kept[name];
  return kept;
}

/**
 * Run a gate in its own process group, capturing all output, stopped at the time budget. Gates
 * run in the `ci` environment class (owner, 2026-11-07: "CI is a key supported env"), so
 * `VIBES_ENV=ci` is set for them and an environment-aware command no-ops or refuses as it
 * declares for ci (vibes-config, explicit no-op).
 */
export function runGate(root: string, gate: Gate, timeoutSeconds: number): Promise<GateResult> {
  const start = performance.now();
  const log = gitPath(root, `vibes-hooks/${gate.name}.log`);
  return new Promise((resolve) => {
    const env = { ...withoutHookGit(), FORCE_COLOR: "0", NO_COLOR: "1", VIBES_ENV: "ci" };
    const child = spawn(gate.command, { cwd: root, shell: true, detached: true, env });
    let output = "";
    let timedOut = false;
    child.stdout.on("data", (d: Buffer) => (output += d.toString()));
    child.stderr.on("data", (d: Buffer) => (output += d.toString()));
    const timer = setTimeout(() => {
      timedOut = true;
      if (child.pid) process.kill(-child.pid, "SIGKILL");
    }, timeoutSeconds * 1000);
    child.on("close", (code) => {
      clearTimeout(timer);
      writeFileSync(log, output);
      resolve({
        name: gate.name,
        ok: code === 0 && !timedOut,
        timedOut,
        seconds: (performance.now() - start) / 1000,
        output,
        log,
      });
    });
  });
}
