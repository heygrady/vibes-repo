import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { git } from "./git.ts";

const MARK = "# vibes-hooks";

export function hookScript(hook: string, runner: string): string {
  return `#!/bin/sh\n${MARK}: fast and quiet; never blocks unless vibes-hooks.json says "block": true.\n# VIBES_HOOKS=off git commit ... skips it.\n[ "$VIBES_HOOKS" = "off" ] && exit 0\nexec ${runner} ${hook}\n`;
}

/**
 * Write `.githooks/pre-commit` and `post-commit` (committed with the repo) and point git at them.
 * A hook file someone else wrote is left alone and reported.
 */
export function install(root: string, runner = "yarn vibes-hooks"): string[] {
  const dir = join(root, ".githooks");
  mkdirSync(dir, { recursive: true });
  const notes: string[] = [];
  for (const hook of ["pre-commit", "post-commit"]) {
    const path = join(dir, hook);
    if (existsSync(path) && !readFileSync(path, "utf8").includes(MARK)) {
      notes.push(`left ${hook}: it is not ours; call "${runner} ${hook}" from it`);
      continue;
    }
    writeFileSync(path, hookScript(hook, runner));
    chmodSync(path, 0o755);
  }
  git(root, ["config", "core.hooksPath", ".githooks"]);
  return [...notes, "hooks installed: .githooks (core.hooksPath)"];
}
