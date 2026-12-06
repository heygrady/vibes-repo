import { execFileSync } from "node:child_process";
import { existsSync, realpathSync } from "node:fs";
import { join, resolve } from "node:path";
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
 * In a checkout, `core.hooksPath` naming any other folder means the hooks do not run: usually a
 * `postinstall` (such as `vp config --hooks`) took it back on the last install. The folder is
 * what counts, not the spelling: an absolute path to this checkout's `.githooks` runs them too
 * (git resolves a relative one against the working tree's root).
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
  if (path === undefined || sameFolder(resolve(root, path), join(root, ".githooks"))) return [];
  return [
    {
      rule: "hooks",
      severity: "warning",
      path: ".",
      key: "hooksPath",
      message: `core.hooksPath is ${path}, not this checkout's .githooks: git runs the hooks there, so the vibes hooks do not run. A postinstall such as \`vp config --hooks\` takes it back on every install; drop that step, then run \`yarn vibes-hooks install\` (it sets core.hooksPath to .githooks).`,
      fixable: false,
    },
  ];
}

function sameFolder(a: string, b: string): boolean {
  try {
    return realpathSync(a) === realpathSync(b);
  } catch {
    return a.replace(/\/+$/, "") === b; // not there: the spelling decides
  }
}
