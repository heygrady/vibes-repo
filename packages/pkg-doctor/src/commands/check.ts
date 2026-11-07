import { define } from "gunshi";
import { checkWorkspaces } from "../check.ts";
import { formatFindings } from "../finding.ts";
import { folders, refuseMissing } from "./folders.ts";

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
