import { existsSync } from "node:fs";
import { join } from "node:path";
import type { Finding } from "../finding.ts";

/**
 * `hooks`: the repo has `.githooks/pre-push`, the guard that keeps `main` moving by merge only
 * (feature-branch ceremony is the baseline, GitHub or local-only). `vibes-hooks install` writes it.
 */
export function checkHooks(root: string): Finding[] {
  if (existsSync(join(root, ".githooks/pre-push"))) return [];
  return [
    {
      rule: "hooks",
      severity: "warning",
      path: ".",
      key: "pre-push",
      message:
        "no .githooks/pre-push: nothing stops a push straight to main. Run `yarn vibes-hooks install` and commit .githooks/ (git-hooks package).",
      fixable: false,
    },
  ];
}
