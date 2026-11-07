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

export function collectSources(root: string, workspaces: readonly Workspace[]): SourceFile[] {
  return workspaces.flatMap((workspace) => {
    const paths: string[] = [];
    walk(root, workspace.dir, paths);
    return paths.toSorted().map((path) => ({
      path,
      workspace,
      text: readFileSync(join(root, path), "utf8"),
    }));
  });
}
