import { define } from "gunshi";
import { checkWorkspaces } from "../check.ts";
import { formatFindings } from "../finding.ts";
import { missingFolders } from "../workspaces.ts";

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

export default define({
  args: { folders },
  run: ({ values }) => {
    // The repo is where the command runs (yarn runs bins from the repo root), not where this file is.
    const root = process.cwd();
    const dirs = values.folders ?? [];
    if (refuseMissing(root, dirs)) return;
    const findings = checkWorkspaces(root, dirs);
    const errors = findings.filter((f) => f.severity === "error").length;
    if (findings.length === 0) console.log("pkg-doctor: ok");
    else {
      console.log(formatFindings(findings));
      console.log(
        `\npkg-doctor: ${errors} error(s), ${findings.length - errors} warning(s). See the package-doctor skill.`,
      );
    }
    if (errors > 0) process.exitCode = 1;
  },
});
