import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { tryGit } from "../../git.ts";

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
  /**
   * How the PR merges, decided after the `pr` step: `auto` (GitHub auto-merge is armed: GitHub
   * merges on green) or `manual` (the CI wait and the `--merge` checkpoint), with `why` it fell back.
   */
  readonly merge?: "auto" | "manual";
  readonly why?: string;
  readonly next?: { readonly name: string; readonly what: string };
}

/** The record's file per checkout: its git dir does not move, so ask git once, not per read. */
const recordPaths = new Map<string, string>();

/** Inside the git dir: never committed, never dirty, shared by every worktree-less agent. */
function recordPath(root: string): string {
  let path = recordPaths.get(root);
  if (path === undefined) {
    path = resolve(
      root,
      tryGit(root, ["rev-parse", "--git-path", "vibes-flow-ceremony.json"]) ??
        ".git/vibes-flow-ceremony.json",
    );
    recordPaths.set(root, path);
  }
  return path;
}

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
