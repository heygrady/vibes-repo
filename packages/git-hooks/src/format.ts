import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import type { Formatter } from "./config.ts";
import { unstagedFiles } from "./git.ts";

/**
 * Format the staged files whose working copy matches what is staged, in the working tree only.
 * Returns the files the formatters changed; post-commit commits them. Files with other unstaged
 * edits are left alone: those edits belong to someone still working.
 */
export function formatStaged(
  root: string,
  formatters: readonly Formatter[],
  staged: readonly string[],
): string[] {
  const present = staged.filter((f) => existsSync(join(root, f)));
  const busy = unstagedFiles(root, present);
  const clean = present.filter((f) => !busy.has(f));
  for (const { pattern, command } of formatters) {
    const re = new RegExp(pattern);
    const files = clean.filter((f) => re.test(f));
    if (files.length === 0) continue;
    const [cmd, ...args] = command;
    if (cmd) spawnSync(cmd, [...args, ...files], { cwd: root, stdio: "ignore" });
  }
  return [...unstagedFiles(root, clean)];
}
