import { OWN_SCOPE, yarnrcMissing } from "../links/yarnrc.ts";
import type { Finding } from "../finding.ts";

/**
 * `yarn-github-scope`, an error: a repo that installs an `@heygrady` package from GitHub Packages
 * needs `.yarnrc.yml` to route the scope there (`npmScopes.heygrady`), or Yarn looks for it on
 * npmjs. Fixable; `pkg-doctor fix` writes the route and the scope's exemption from the age gate
 * (repo-doctor's `fixYarnrc`; the exemption itself is the `age-gate` rule's).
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
      message: `.yarnrc.yml is missing ${missing.join(" and ")}: the repo installs @${OWN_SCOPE} packages from GitHub Packages, and without the route Yarn looks for them on npmjs.`,
    },
  ];
}
