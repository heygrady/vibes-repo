import { define } from "gunshi";
import { checkWorkspaces } from "../check.ts";
import { formatFindings } from "../finding.ts";
import { fixWorkspaces } from "../fix.ts";
import { folders, refuseMissing } from "./folders.ts";

export default define({
  args: { folders },
  run: ({ values }) => {
    const root = process.cwd();
    const dirs = values.folders ?? [];
    if (refuseMissing(root, dirs)) return;
    const result = fixWorkspaces(root, dirs);
    const fixed = result.filter((f) => f.fixable);
    const kept = result.filter((f) => !f.fixable);
    if (kept.length > 0) console.log(`pkg-doctor: left in place:\n${formatFindings(kept)}\n`);
    console.log(
      fixed.length === 0
        ? "pkg-doctor: nothing to fix"
        : `pkg-doctor: fixed ${fixed.length}:\n${formatFindings(fixed)}`,
    );
    const left = checkWorkspaces(root, dirs);
    if (left.length > 0)
      console.log(`\nstill to do by hand (package-doctor skill):\n${formatFindings(left)}`);
  },
});
