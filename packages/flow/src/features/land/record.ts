import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { gitDirFile } from "../ceremony/resume.ts";
import type { LandStep } from "./steps.ts";

/** How far a landing got, so a rerun (from the branch or from `main`) resumes where it stopped. */
export interface LandRecord {
  /** The feature branch and its PR; both unset when the landing is only an open version PR. */
  readonly branch?: string;
  readonly pr?: number;
  readonly done: readonly LandStep[];
  readonly mergeCommit?: string;
  readonly versionPr?: number;
  readonly versionMerge?: string;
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
