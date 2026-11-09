import { define } from "gunshi";
import { checkRepo } from "../check.ts";
import { formatFindings } from "../finding.ts";

/**
 * The repo layer alone, strict: every finding, with no `off` entries or baseline (those are the
 * umbrella's, `pkg-doctor check`, which runs these too). Exit 1 on errors.
 */
export default define({
  run: () => {
    // The repo is where the command runs (yarn runs bins from the repo root).
    const findings = checkRepo(process.cwd());
    if (findings.length > 0) console.log(`${formatFindings(findings)}\n`);
    const errors = findings.filter((f) => f.severity === "error").length;
    console.log(
      findings.length === 0
        ? "repo-doctor: ok"
        : `repo-doctor: ${errors} error(s), ${findings.length - errors} warning(s). See the package-doctor skill.`,
    );
    if (errors > 0) process.exitCode = 1;
  },
});
