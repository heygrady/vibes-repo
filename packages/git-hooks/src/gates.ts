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
    const env: Record<string, string | undefined> = {
      ...process.env,
      FORCE_COLOR: "0",
      NO_COLOR: "1",
      VIBES_ENV: "ci",
    };
    delete env.GIT_INDEX_FILE; // the gate checks the working tree, not the commit's index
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
