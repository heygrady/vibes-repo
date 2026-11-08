import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { git } from "./git.ts";

const MARK = "# vibes-hooks";

export function hookScript(hook: string, runner: string): string {
  return `#!/bin/sh\n${MARK}: fast and quiet; never blocks unless vibes-hooks.json says "block": true.\n# VIBES_HOOKS=off git commit ... skips it.\n[ "$VIBES_HOOKS" = "off" ] && exit 0\nexec ${runner} ${hook}\n`;
}

/** How the hook scripts call the tool: through Yarn, or through Node by path (a repo without Yarn). */
export type Runner = "yarn" | "node";

/**
 * The command a hook script runs. `node` points at this package's own `cli.ts` (Node 24 strips the
 * types), written from `$HOME` when it lives there so the script works on any of the owner's machines.
 */
export function runnerCommand(runner: Runner, cli = join(import.meta.dirname, "cli.ts")): string {
  if (runner === "yarn") return "yarn vibes-hooks";
  const home = homedir();
  const path = cli.startsWith(`${home}/`) ? `$HOME${cli.slice(home.length)}` : cli;
  return `node "${path}"`;
}

/**
 * Write `.githooks/pre-commit`, `post-commit` and `pre-push` (committed with the repo) and point git at them.
 * A hook file someone else wrote is left alone and reported.
 */
export function install(root: string, runner = runnerCommand("yarn")): string[] {
  const dir = join(root, ".githooks");
  mkdirSync(dir, { recursive: true });
  const notes: string[] = [];
  for (const hook of ["pre-commit", "post-commit", "pre-push"]) {
    const path = join(dir, hook);
    if (existsSync(path) && !readFileSync(path, "utf8").includes(MARK)) {
      notes.push(`left ${hook}: it is not ours; call "${runner} ${hook}" from it`);
      continue;
    }
    writeFileSync(path, hookScript(hook, runner));
    chmodSync(path, 0o755);
  }
  if (isLinkedWorktree(root)) {
    // Worktrees share .git/config: a plain `git config` would point the main checkout (and every
    // other worktree) at this tree's hooks. Per-worktree config keeps the setting here.
    git(root, ["config", "extensions.worktreeConfig", "true"]);
    git(root, ["config", "--worktree", "core.hooksPath", ".githooks"]);
    return [...notes, "hooks installed: .githooks (core.hooksPath, this worktree only)"];
  }
  git(root, ["config", "core.hooksPath", ".githooks"]);
  return [...notes, "hooks installed: .githooks (core.hooksPath)"];
}

/** A tree made by `git worktree add`: its git dir is not the shared one. */
function isLinkedWorktree(root: string): boolean {
  const [gitDir, common] = git(root, [
    "rev-parse",
    "--path-format=absolute",
    "--git-dir",
    "--git-common-dir",
  ]).split("\n");
  return gitDir !== common;
}
