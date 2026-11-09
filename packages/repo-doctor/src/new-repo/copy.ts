import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

function git(cwd: string, args: string[]): Buffer {
  const done = spawnSync("git", ["-C", cwd, ...args], { maxBuffer: 1 << 30 });
  if (done.status !== 0)
    throw new Error(`git ${args[0]} in ${cwd}: ${done.stderr.toString().trim() || "failed"}`);
  return done.stdout;
}

/** The template's HEAD commit, short: the new repo says which template it started from. */
export function templateHead(template: string): string {
  return git(template, ["rev-parse", "--short", "HEAD"]).toString().trim();
}

/**
 * Copy the template's tracked files at HEAD into `target` with `git archive`: links stay links,
 * untracked and ignored files (node_modules, .venv, .local) stay behind, the template is only read.
 */
export function extractTemplate(template: string, target: string): void {
  const tar = git(template, ["archive", "--format=tar", "HEAD"]);
  const done = spawnSync("tar", ["-x", "-C", target], { input: tar, maxBuffer: 1 << 30 });
  if (done.status !== 0) throw new Error(`tar: ${done.stderr.toString().trim() || "failed"}`);
}

/** Folders that hold no names to rename: the vendored Yarn release, and git's own. */
const SKIPPED = new Set([".git", ".yarn"]);

/** Every regular text file under `root`, repo-relative; links are not followed. */
export function textFiles(root: string, dir = ""): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(join(root, dir), { withFileTypes: true })) {
    const path = dir ? `${dir}/${entry.name}` : entry.name;
    if (entry.isDirectory() && !SKIPPED.has(entry.name)) out.push(...textFiles(root, path));
    else if (entry.isFile() && !readFileSync(join(root, path)).includes(0)) out.push(path);
  }
  return out;
}
