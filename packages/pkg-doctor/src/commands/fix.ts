import { define } from "gunshi";
import { formatFindings } from "../finding.ts";
import { fixWorkspaces } from "../fix.ts";
import { looseCheck } from "../loose.ts";
import { config, folders, refuseMissing } from "./folders.ts";

export default define({
  args: { folders, config },
  run: ({ values }) => {
    const root = process.cwd();
    const dirs = values.folders ?? [];
    if (refuseMissing(root, dirs, values.config)) return;
    // A rule turned off is a practice the repo keeps: fix leaves it alone.
    const off = looseCheck(root, dirs, values.config).off;
    const skip = (f: { rule: string; path: string }) =>
      off.some((o) => o.rule === f.rule && o.path === f.path);
    const result = fixWorkspaces(root, dirs, skip);
    const fixed = result.filter((f) => f.fixable);
    const kept = result.filter((f) => !f.fixable);
    if (kept.length > 0) console.log(`pkg-doctor: left in place:\n${formatFindings(kept)}\n`);
    console.log(
      fixed.length === 0
        ? "pkg-doctor: nothing to fix"
        : `pkg-doctor: fixed ${fixed.length}:\n${formatFindings(fixed)}`,
    );
    const left = looseCheck(root, dirs, values.config).shown;
    if (left.length > 0)
      console.log(`\nstill to do by hand (package-doctor skill):\n${formatFindings(left)}`);
  },
});
