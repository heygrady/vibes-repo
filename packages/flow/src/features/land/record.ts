import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { gitDirFile } from "../ceremony/resume.ts";
import type { LandStep } from "./steps.ts";

/** How far a landing got, so a rerun (from the branch or from `main`) resumes where it stopped. */
export interface LandRecord {
  /** The feature branch and its PR. */
  readonly branch?: string;
  readonly pr?: number;
  readonly done: readonly LandStep[];
  readonly mergeCommit?: string;
  /**
   * Whether the PR brings versions with no tag yet (the ceremony's version step), read on the
   * branch before the merge: only then does `release.yml` run (on a CHANGELOG change) and get
   * watched. Unset (a landing resumed from before, or begun off the branch): watched.
   */
  readonly versioned?: boolean;
}

const file = (root: string): string => gitDirFile(root, "vibes-flow-land.json");

export function readLandRecord(root: string): LandRecord | undefined {
  const path = file(root);
  return existsSync(path) ? (JSON.parse(readFileSync(path, "utf8")) as LandRecord) : undefined;
}

export function writeLandRecord(root: string, record: LandRecord): void {
  writeFileSync(file(root), `${JSON.stringify(record, null, 2)}\n`);
}

export function clearLandRecord(root: string): void {
  rmSync(file(root), { force: true });
}
