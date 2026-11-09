import { OWN_SCOPE, yarnrcMissing } from "@heygrady/repo-doctor";
import type { Finding } from "../finding.ts";

/**
 * `yarn-github-scope`, an error: a repo that installs an `@heygrady` package from GitHub Packages
 * needs `.yarnrc.yml` to route the scope there (`npmScopes.heygrady`) and to preapprove it
 * (`npmPreapprovedPackages: ["@heygrady/*"]`). Without the preapproval Yarn's age gate refuses
 * a freshly published version as "quarantined". Fixable; `pkg-doctor fix` writes both
 * (repo-doctor's `fixYarnrc`).
 */
export function checkYarnrc(root: string): Finding[] {
  const missing = yarnrcMissing(root);
  if (missing.length === 0) return [];
  return [
    {
      rule: "yarn-github-scope",
      severity: "error",
      path: ".",
      key: "yarnrc",
      fixable: true,
      message: `.yarnrc.yml is missing ${missing.join(" and ")}: the repo installs @${OWN_SCOPE} packages from GitHub Packages, and Yarn's age gate refuses a fresh version as "quarantined" without them.`,
    },
  ];
}
