import type { Violation } from "../violation.ts";
import type { Workspace } from "../workspaces.ts";

/** Where the ownership map is looked for, in order, unless `code-rules.json` names one. */
export const OWNERSHIP_DOCS: readonly string[] = ["docs/code-organization.md", "AGENTS.md"];

/** Every workspace has a row in the ownership map saying which domain it owns. */
export function checkOwnership(
  workspaces: readonly Workspace[],
  doc: string,
  docPath: string,
): Violation[] {
  return workspaces
    .filter((w) => !doc.includes(`\`${w.dir}\``))
    .map((w) => ({
      rule: "ownership-map",
      severity: "warning",
      path: w.dir,
      message: `add a row to the ownership map in ${docPath}: what domain it owns.`,
    }));
}
