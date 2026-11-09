import { existsSync } from "node:fs";
import { missingFolders } from "@heygrady/repo-doctor";

/** The arguments `check`, `fix` and `baseline` share. */
export const folders = {
  type: "positional",
  multiple: true,
  required: false,
  description: "Workspace folders to look at (default: all of them)",
} as const;

/** A `pkg-doctor.json` elsewhere, so a repo can be checked without writing into it. */
export const config = {
  type: "string",
  description: "Read pkg-doctor.json from here instead (its baseline sits beside it)",
} as const;

/** Refuse folders (or a `--config`) that are not there, so a typo is not reported as "ok". */
export function refuseMissing(root: string, dirs: readonly string[], configPath?: string): boolean {
  const missing = missingFolders(root, dirs).map((dir) => `no such folder: ${dir}`);
  if (configPath !== undefined && !existsSync(configPath))
    missing.push(`no such config: ${configPath}`);
  for (const why of missing) console.error(`pkg-doctor: ${why}`);
  if (missing.length > 0) process.exitCode = 2;
  return missing.length > 0;
}
