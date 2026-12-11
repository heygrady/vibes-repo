import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import type { Workspace } from "./workspaces.ts";

export const SOURCE_EXTENSIONS: readonly string[] = [
  ".ts",
  ".tsx",
  ".mts",
  ".js",
  ".mjs",
  ".astro",
  ".py",
];

/** Generated, installed or built folders; never ours to organize. */
const SKIPPED_DIRS = new Set([
  "node_modules",
  "dist",
  "build",
  ".astro",
  ".venv",
  "__pycache__",
  ".pytest_cache",
  ".ruff_cache",
  "coverage",
]);

export interface SourceFile {
  /** Repo-relative path with `/` separators. */
  readonly path: string;
  readonly workspace: Workspace;
  readonly text: string;
}

export function lineCount(text: string): number {
  if (text.length === 0) return 0;
  return text.split("\n").length - (text.endsWith("\n") ? 1 : 0);
}

export function extension(path: string): string {
  return /\.[^./]+$/.exec(path)?.[0] ?? "";
}

export function baseName(path: string): string {
  const file = path.slice(path.lastIndexOf("/") + 1);
  return file.slice(0, file.length - extension(file).length);
}

function walk(root: string, dir: string, out: string[]): void {
  for (const name of readdirSync(join(root, dir))) {
    if (SKIPPED_DIRS.has(name) || name.startsWith(".")) continue;
    const path = `${dir}/${name}`;
    if (statSync(join(root, path)).isDirectory()) walk(root, path, out);
    else if (SOURCE_EXTENSIONS.includes(extension(name))) out.push(path);
  }
}

/**
 * The files git would track (committed, or new and not ignored), relative to `root`; undefined
 * outside a git work tree. Ignored files are build output, never ours to organize.
 */
export function gitVisible(root: string): Set<string> | undefined {
  try {
    const out = execFileSync("git", ["-C", root, "ls-files", "-co", "--exclude-standard"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      maxBuffer: 256 * 1024 * 1024,
    });
    return new Set(out.split("\n").filter(Boolean));
  } catch {
    return undefined;
  }
}

function walkAll(root: string, dir: string, out: string[]): void {
  for (const name of readdirSync(join(root, dir))) {
    if (SKIPPED_DIRS.has(name) || name.startsWith(".")) continue;
    const path = dir ? `${dir}/${name}` : name;
    if (statSync(join(root, path)).isDirectory()) walkAll(root, path, out);
    else out.push(path);
  }
}

/**
 * Every file in the repo, any extension, that is there now: what git would track (a tracked file
 * deleted in the working tree is gone), or outside a git work tree everything outside the skipped
 * and dot folders. Sorted, repo-relative.
 */
export function repoFiles(root: string, visible = gitVisible(root)): string[] {
  if (!visible) {
    const out: string[] = [];
    walkAll(root, "", out);
    return out.toSorted();
  }
  return [...visible]
    .filter((path) => statSync(join(root, path), { throwIfNoEntry: false })?.isFile() ?? false)
    .toSorted();
}

export function collectSources(root: string, workspaces: readonly Workspace[]): SourceFile[] {
  const visible = gitVisible(root);
  return workspaces.flatMap((workspace) => {
    const paths: string[] = [];
    walk(root, workspace.dir, paths);
    const kept = visible ? paths.filter((p) => visible.has(p)) : paths;
    return kept.toSorted().map((path) => ({
      path,
      workspace,
      text: readFileSync(join(root, path), "utf8"),
    }));
  });
}
