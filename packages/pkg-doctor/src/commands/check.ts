import { define } from "gunshi";
import { formatFindings } from "@heygrady/repo-doctor";
import { looseCheck, summaryLine } from "../loose.ts";
import { config, folders, refuseMissing } from "./folders.ts";

export default define({
  args: { folders, config },
  run: ({ values }) => {
    // The repo is where the command runs (yarn runs bins from the repo root), not where this file is.
    const root = process.cwd();
    const dirs = values.folders ?? [];
    if (refuseMissing(root, dirs, values.config)) return;
    const loose = looseCheck(root, dirs, values.config);
    if (loose.shown.length > 0) console.log(`${formatFindings(loose.shown)}\n`);
    console.log(summaryLine(loose));
    if (loose.shown.some((f) => f.severity === "error")) process.exitCode = 1;
  },
});
