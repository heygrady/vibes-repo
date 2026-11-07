import { missingFolders } from "../workspaces.ts";

/** The folders argument `check` and `fix` share. */
export const folders = {
  type: "positional",
  multiple: true,
  required: false,
  description: "Workspace folders to look at (default: all of them)",
} as const;

/** Refuse folders that are not there, so a typo is not reported as "ok". */
export function refuseMissing(root: string, dirs: readonly string[]): boolean {
  const missing = missingFolders(root, dirs);
  for (const dir of missing) console.error(`pkg-doctor: no such folder: ${dir}`);
  if (missing.length > 0) process.exitCode = 2;
  return missing.length > 0;
}
