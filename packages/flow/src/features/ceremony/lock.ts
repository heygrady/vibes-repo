import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { hostname } from "node:os";
import { RefusalError } from "../../errors.ts";
import { REFUSALS } from "../finish/refusals.ts";
import { clockOf } from "./log.ts";
import { gitDirFile } from "./resume.ts";

/**
 * The lock a running ceremony (or `land`) holds on its tree: `vibes-flow-lock.json` in the
 * worktree's own git dir, so it blocks the commands that move this tree and no other worktree's.
 * It lives as long as the process that took it: released when that process ends, done or not, and
 * stale (not honored) once that process is gone.
 */
export interface FlowLock {
  readonly command: "ceremony" | "land";
  /** The branch it is landing; unset for a landing of only the version PR. */
  readonly branch?: string;
  readonly pid: number;
  readonly host: string;
  /** ISO time it was taken. */
  readonly started: string;
}

export interface LockState extends FlowLock {
  /** Its process is gone (on this host): the next command that checks it clears it. */
  readonly stale: boolean;
}

export const lockPath = (root: string): string => gitDirFile(root, "vibes-flow-lock.json");

function alive(lock: FlowLock): boolean {
  if (lock.host !== hostname()) return true; // cannot ask another machine: honor it
  try {
    process.kill(lock.pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
}

/** The lock on this tree, if any. An unreadable lock file is reported as stale. */
export function readLock(root: string): LockState | undefined {
  let text: string;
  try {
    text = readFileSync(lockPath(root), "utf8");
  } catch {
    return undefined;
  }
  try {
    const lock = JSON.parse(text) as FlowLock;
    return { ...lock, stale: !alive(lock) };
  } catch {
    return { command: "ceremony", pid: 0, host: "", started: "", stale: true };
  }
}

/** `RELEASE CEREMONY feat/x since 14:02`: what holds the tree, for refusals and `status`. */
export function lockLabel(lock: FlowLock): string {
  const what = lock.command === "land" ? "LANDING" : "RELEASE CEREMONY";
  const since = lock.started ? ` since ${clockOf(new Date(lock.started))}` : "";
  return `${what} ${lock.branch ?? "the version PR"}${since}`;
}

const mine = (lock: FlowLock): boolean => lock.pid === process.pid && lock.host === hostname();

function refusal(lock: FlowLock, fix?: string): RefusalError {
  return new RefusalError(
    [
      {
        ...REFUSALS.ceremony,
        message: `${lockLabel(lock)}; your changes are safe uncommitted`,
        ...(fix ? { fix } : {}),
      },
    ],
    `held by pid ${lock.pid}`,
  );
}

/**
 * Run `body` holding the tree's lock. Held by this process already (the ceremony's own `land`
 * and branch steps): run it, and leave the release to the outer holder. Held by another live
 * process: refused (`ceremony`). A stale lock is replaced.
 */
export function withLock<T>(
  root: string,
  command: FlowLock["command"],
  branch: string | undefined,
  body: () => T,
): T {
  const lock: FlowLock = {
    command,
    ...(branch ? { branch } : {}),
    pid: process.pid,
    host: hostname(),
    started: new Date().toISOString(),
  };
  for (let attempt = 0; ; attempt++) {
    try {
      writeFileSync(lockPath(root), `${JSON.stringify(lock, null, 2)}\n`, { flag: "wx" });
      break;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      const held = readLock(root);
      if (held && mine(held)) return body();
      if (held && !held.stale)
        throw refusal(held, "one ceremony or landing at a time: rerun once it ends");
      if (attempt > 0) throw error;
      rmSync(lockPath(root), { force: true });
    }
  }
  try {
    return body();
  } finally {
    rmSync(lockPath(root), { force: true });
  }
}

export interface RespectOptions {
  /** Block until the lock is released (or its process is gone) instead of refusing. */
  readonly wait?: boolean;
  /** Seconds between looks while waiting (default 5). */
  readonly pollSeconds?: number;
  /** The refusal's fix line, for the caller's own next step. */
  readonly fix?: string;
  /** Progress on stderr: the wait, a stale lock cleared. */
  readonly say?: (line: string) => void;
}

const sleep = (seconds: number) =>
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, seconds * 1000);

/**
 * For the commands that move the tree (`commit`, `branch`): go on when no other live process
 * holds the lock; refuse (`ceremony`) when one does, or with `wait`, block until it is released.
 * A stale lock is cleared and said. The wait has no clock of its own: the holder's life bounds
 * it, and every wait the ceremony makes (CI, the release workflow) is bounded.
 */
export function respectLock(root: string, o: RespectOptions = {}): void {
  let said = false;
  for (;;) {
    const held = readLock(root);
    if (!held || mine(held)) return;
    if (held.stale) {
      rmSync(lockPath(root), { force: true });
      o.say?.(`cleared a stale lock: ${lockLabel(held)} (pid ${held.pid} is gone)`);
      return;
    }
    if (!o.wait) throw refusal(held, o.fix);
    if (!said) o.say?.(`waiting: ${lockLabel(held)} holds this tree (pid ${held.pid})`);
    said = true;
    sleep(o.pollSeconds ?? 5);
  }
}
