import { spawnSync } from "node:child_process";
import type { LinkResult } from "../links/index.ts";
import { skillsAfterPin } from "../skills/link.ts";

/** The `--no-sync` flag `link` and `pin` share. */
export const sync = {
  type: "boolean",
  negatable: true,
  default: true,
  description: "Run the install after (yarn; uv lock and uv sync --inexact); --no-sync prints it",
} as const;

/**
 * Print what changed, then run the install (or print it, with `--no-sync`), then relink
 * `.agents/skills` when a skills package was among them.
 */
export function report(root: string, result: LinkResult, run: boolean): void {
  install(root, result, run);
  if (process.exitCode) return;
  for (const line of skillsAfterPin(root, result.name.split(", "))) console.log(line);
}

function install(root: string, result: LinkResult, run: boolean): void {
  for (const line of result.changed) console.log(line);
  for (const command of result.sync) {
    const text = command.join(" ");
    if (!run) {
      console.log(`next: ${text}`);
      continue;
    }
    console.error(`repo-doctor: ${text}`);
    const [bin = "", ...args] = command;
    const done = spawnSync(bin, args, { cwd: root, stdio: "inherit" });
    if (done.status !== 0) {
      console.error(`repo-doctor: ${text} failed; the manifest change is kept`);
      process.exitCode = 1;
      return;
    }
  }
}
