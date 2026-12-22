/**
 * What the machine check may touch, in one interface: the commands it runs and the few file
 * operations it needs. Everything else in `src/machine/` is logic over it, so the tests hand in a
 * scripted machine and never run a command or read a disk.
 */
import { spawnSync } from "node:child_process";
import { lstatSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export const DAY_MS = 24 * 60 * 60 * 1000;
/** Owner, 2026-12-21: "We don't need history more than 7 days ago". */
export const KEEP_DAYS = 7;

export interface CommandResult {
  /** The exit code; null when the command is not installed or did not finish. */
  readonly status: number | null;
  readonly out: string;
  readonly err: string;
}

/** What is in a folder, counted without following a link. */
export interface Tree {
  readonly bytes: number;
  /** Bytes in files last written before the cutoff. */
  readonly oldBytes: number;
  readonly files: number;
  /** The newest write of anything inside, in ms; Infinity when part of it cannot be read. */
  readonly newest: number;
  /** Folders that hold a `.git`: a clone (a folder) or a worktree (a file). */
  readonly repos: readonly { readonly path: string; readonly worktree: boolean }[];
}

export interface Machine {
  readonly home: string;
  readonly uid: number;
  readonly now: number;
  readonly run: (command: string, args: readonly string[]) => CommandResult;
  readonly exists: (path: string) => boolean;
  readonly read: (path: string) => string | undefined;
  /** The names in a folder, sorted, with whether each is a folder itself; none when it is gone. */
  readonly list: (path: string) => readonly { readonly name: string; readonly dir: boolean }[];
  readonly tree: (path: string, cutoff: number) => Tree;
  readonly remove: (path: string) => void;
}

/** The time before which something is older than the days we keep. */
export function cutoffOf(m: Machine): number {
  return m.now - KEEP_DAYS * DAY_MS;
}

const code = (error: unknown): string | undefined => (error as NodeJS.ErrnoException).code;

function walk(root: string, cutoff: number): Tree {
  let [bytes, oldBytes, files, newest] = [0, 0, 0, 0];
  const repos: { path: string; worktree: boolean }[] = [];
  const visit = (path: string): void => {
    try {
      const st = lstatSync(path);
      newest = Math.max(newest, st.mtimeMs);
      if (!st.isDirectory()) {
        files += 1;
        bytes += st.blocks * 512;
        if (st.mtimeMs < cutoff) oldBytes += st.blocks * 512;
        return;
      }
      for (const entry of readdirSync(path, { withFileTypes: true })) {
        if (entry.name === ".git") repos.push({ path, worktree: !entry.isDirectory() });
        visit(join(path, entry.name));
      }
    } catch (error) {
      if (code(error) !== "ENOENT") newest = Infinity; // unknown inside: never called idle
    }
  };
  visit(root);
  return { bytes, oldBytes, files, newest, repos };
}

/** This machine. A command gets five minutes. */
export function thisMachine(): Machine {
  return {
    home: homedir(),
    uid: process.getuid?.() ?? -1,
    now: Date.now(),
    run: (command, args) => {
      const got = spawnSync(command, args, {
        encoding: "utf8",
        timeout: 300_000,
        maxBuffer: 2 ** 28,
        stdio: ["ignore", "pipe", "pipe"],
      });
      return { status: got.status, out: got.stdout ?? "", err: got.stderr ?? "" };
    },
    exists: (path) => lstatSync(path, { throwIfNoEntry: false }) !== undefined,
    read: (path) => {
      try {
        return readFileSync(path, "utf8");
      } catch {
        return undefined;
      }
    },
    list: (path) => {
      try {
        return readdirSync(path, { withFileTypes: true })
          .map((e) => ({ name: e.name, dir: e.isDirectory() }))
          .sort((a, b) => a.name.localeCompare(b.name));
      } catch {
        return [];
      }
    },
    tree: walk,
    remove: (path) => rmSync(path, { recursive: true, force: true }),
  };
}
