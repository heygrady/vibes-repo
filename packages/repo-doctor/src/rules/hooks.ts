import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import type { Finding } from "../finding.ts";

/** The `core.hooksPath` git uses in the checkout at `root` (worktree, local or global), if set. */
function hooksPath(root: string): string | undefined {
  try {
    return execFileSync("git", ["config", "--get", "core.hooksPath"], {
      cwd: root,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return undefined; // unset (git exits 1)
  }
}

/**
 * `hooks`: the repo has `.githooks/pre-push`, the guard that keeps `main` moving by merge only
 * (feature-branch ceremony is the baseline, GitHub or local-only). `vibes-hooks install` writes it.
 * In a checkout, `core.hooksPath` set to anything else means the hooks do not run: usually a
 * `postinstall` (such as `vp config --hooks`) took it back on the last install.
 */
export function checkHooks(root: string): Finding[] {
  if (!existsSync(join(root, ".githooks/pre-push")))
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
  // Only a checkout of its own: outside one, git would read some other repo's or the global config.
  if (!existsSync(join(root, ".git"))) return [];
  const path = hooksPath(root);
  if (path === undefined || path.replace(/\/+$/, "") === ".githooks") return [];
  return [
    {
      rule: "hooks",
      severity: "warning",
      path: ".",
      key: "hooksPath",
      message: `core.hooksPath is ${path}, not .githooks: the vibes hooks do not run. A postinstall such as \`vp config --hooks\` takes it back on every install; drop that step, then run \`yarn vibes-hooks install\`.`,
      fixable: false,
    },
  ];
}
