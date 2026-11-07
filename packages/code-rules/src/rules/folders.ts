import { baseName, type SourceFile } from "../sources.ts";
import type { Violation } from "../violation.ts";
import { isEntryFile } from "./entry-files.ts";

/** Names that say "container", not "domain". */
export const BUCKET_NAMES: ReadonlySet<string> = new Set([
  "utils",
  "util",
  "helpers",
  "helper",
  "misc",
  "common",
  "shared",
  "constants",
  "stuff",
]);

function parentDir(path: string): string {
  return path.slice(0, path.lastIndexOf("/"));
}

export function checkBucketNames(files: readonly SourceFile[]): Violation[] {
  const reported = new Set<string>();
  const violations: Violation[] = [];
  for (const file of files) {
    const segments = file.path.slice(file.workspace.dir.length + 1).split("/");
    segments.forEach((segment, index) => {
      const isFile = index === segments.length - 1;
      const name = isFile ? baseName(segment) : segment;
      if (!BUCKET_NAMES.has(name)) return;
      const path = isFile
        ? file.path
        : `${file.workspace.dir}/${segments.slice(0, index + 1).join("/")}`;
      if (reported.has(path)) return;
      reported.add(path);
      violations.push({
        rule: "bucket-name",
        severity: "warning",
        path,
        message: `"${name}" names a container, not a domain; name it for what it owns.`,
        key: name,
      });
    });
  }
  return violations;
}

/**
 * A folder holding one module plus its index/__init__: demote it to a flat file. Not a CLI's
 * `commands/`: it is the route table's target, one module per command (cli-feature skill), and a
 * new tool starts with one.
 */
export function checkSingleModuleFolders(files: readonly SourceFile[]): Violation[] {
  const byDir = new Map<string, SourceFile[]>();
  for (const file of files) {
    const dir = parentDir(file.path);
    byDir.set(dir, [...(byDir.get(dir) ?? []), file]);
  }
  const violations: Violation[] = [];
  for (const [dir, dirFiles] of byDir) {
    const { workspace } = dirFiles[0] as SourceFile;
    // The workspace folder itself is a root too: a Deno member keeps mod.ts there.
    const roots = [
      workspace.dir,
      `${workspace.dir}/src`,
      `${workspace.dir}/src/${workspace.module ?? ""}`,
    ];
    if (roots.includes(dir) || baseName(dir) === "commands") continue;
    const entry = dirFiles.find((f) => isEntryFile(f.path, f.workspace));
    const modules = dirFiles.filter((f) => !isEntryFile(f.path, f.workspace));
    const hasSubfolders = [...byDir.keys()].some((other) => other.startsWith(`${dir}/`));
    if (entry && modules.length === 1 && !hasSubfolders) {
      const only = modules[0] as SourceFile;
      violations.push({
        rule: "single-module-folder",
        severity: "warning",
        path: dir,
        message: `holds only ${baseName(only.path)} and an index; make it a flat file named for the domain.`,
      });
    }
  }
  return violations;
}
