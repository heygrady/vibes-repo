import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { applyBackupScope, type BackupRunner, tmutilRunner } from "@heygrady/repo-doctor";
import { loadConfig } from "./config.ts";
import { git } from "./git.ts";

const MARK = "# vibes-hooks";

export function hookScript(hook: string, runner: string): string {
  // commit-msg is an opt-in that blocks; it needs git's message file ("$1").
  const note =
    hook === "commit-msg"
      ? `${MARK}: the commit-msg check vibes-hooks.json opts into; it blocks a bad message.`
      : `${MARK}: fast and quiet; never blocks unless vibes-hooks.json says "block": true.`;
  const args = hook === "commit-msg" ? ' "$1"' : "";
  return `#!/bin/sh\n${note}\n# VIBES_HOOKS=off git commit ... skips it.\n[ "$VIBES_HOOKS" = "off" ] && exit 0\nexec ${runner} ${hook}${args}\n`;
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
 * Write `.githooks/pre-commit`, `post-commit` and `pre-push`, and `commit-msg` when `vibes-hooks.json`
 * opts in (committed with the repo), and point git at them.
 * A hook file someone else wrote is left alone and reported.
 */
export function install(root: string, runner = runnerCommand("yarn")): string[] {
  const dir = join(root, ".githooks");
  mkdirSync(dir, { recursive: true });
  const notes: string[] = [];
  const hooks = ["pre-commit", "post-commit", "pre-push"];
  if (loadConfig(root).commitMsg !== false) hooks.push("commit-msg");
  for (const hook of hooks) {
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

/**
 * Keep the repo's rebuildable folders out of Time Machine (repo-doctor's backup scope, the same
 * function `repo-doctor storage --apply-backup-scope` runs), printing what it excluded. Idempotent;
 * a sticky exclusion is lost when a folder is recreated, so it runs at every install. It never
 * fails the install: a problem comes back as a note.
 */
export function applyBackup(root: string, runner: BackupRunner = tmutilRunner()): string[] {
  try {
    return applyBackupScope(root, runner).map((p) => `excluded from Time Machine: ${p}`);
  } catch (error) {
    return [`backup scope skipped: ${error instanceof Error ? error.message : String(error)}`];
  }
}
