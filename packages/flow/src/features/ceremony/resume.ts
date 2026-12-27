import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { tryGit } from "../../git.ts";
import { readPr } from "../finish/pr.ts";

/** One hot link the ceremony pinned, kept so the next branch can link it again. */
export interface PinnedLink {
  readonly language: "ts" | "py";
  readonly name: string;
  /** The package folder in the other repo (absolute). */
  readonly dir: string;
}

/** The ceremony's record of how far it got, so a rerun resumes at the step that stopped. */
export interface CeremonyRecord {
  readonly branch: string;
  readonly done: readonly string[];
  readonly pinned: readonly PinnedLink[];
  readonly pr?: number;
  readonly mergeCommit?: string;
  readonly next?: { readonly name: string; readonly what: string };
}

/** Each record file per checkout: its git dir does not move, so ask git once, not per read. */
const recordPaths = new Map<string, string>();

/**
 * A flow record's file, inside the git dir: never committed, never dirty, shared by every
 * worktree-less agent. The ceremony's is `vibes-flow-ceremony.json`, the landing's
 * `vibes-flow-land.json`.
 */
export function gitDirFile(root: string, name: string): string {
  const key = `${root}\0${name}`;
  let path = recordPaths.get(key);
  if (path === undefined) {
    path = resolve(root, tryGit(root, ["rev-parse", "--git-path", name]) ?? `.git/${name}`);
    recordPaths.set(key, path);
  }
  return path;
}

const recordPath = (root: string): string => gitDirFile(root, "vibes-flow-ceremony.json");

export function readRecord(root: string): CeremonyRecord | undefined {
  const file = recordPath(root);
  return existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as CeremonyRecord) : undefined;
}

export function writeRecord(root: string, record: CeremonyRecord): void {
  writeFileSync(recordPath(root), `${JSON.stringify(record, null, 2)}\n`);
}

export function clearRecord(root: string): void {
  rmSync(recordPath(root), { force: true });
}

/**
 * The record to resume from the branch HERE. A record of another branch whose ceremony already
 * landed (its PR is merged and the branch is gone here: the landing finished from another run, or
 * by hand) has nothing left to resume, so it is cleared. An unreadable PR is not proof: the
 * record is returned, and the ceremony refuses it.
 */
export function openRecord(
  root: string,
  here: string | undefined,
  say: (line: string) => void,
  env?: NodeJS.ProcessEnv,
): CeremonyRecord | undefined {
  const record = readRecord(root);
  if (record?.pr === undefined || here === undefined || here === "main" || here === record.branch)
    return record;
  const prState = readPr(root, String(record.pr), env).state;
  if (prState !== "merged" && prState !== "closed") return record;
  clearRecord(root);
  rmSync(gitDirFile(root, "vibes-flow-land.json"), { force: true });
  say(
    `record: cleared the stale one left for ${record.branch}; its PR #${record.pr} is ${prState}`,
  );
  return undefined;
}
