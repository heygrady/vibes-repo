import { posix } from "node:path";
import { extension, type SourceFile } from "../sources.ts";
import { pyImportModules, stripPyComments, tsImportSpecifiers } from "../syntax.ts";
import type { Violation } from "../violation.ts";
import type { Workspace } from "../workspaces.ts";

const TS_LIKE = new Set([".ts", ".tsx", ".mts", ".js", ".mjs", ".astro"]);

function checkTsImports(file: SourceFile, workspaces: readonly Workspace[]): Violation[] {
  const violations: Violation[] = [];
  const v = (message: string): void => {
    violations.push({ rule: "import-boundary", severity: "error", path: file.path, message });
  };
  const own = file.workspace;
  for (const spec of tsImportSpecifiers(file.text)) {
    if (spec.startsWith(".")) {
      const target = posix.normalize(posix.join(posix.dirname(file.path), spec));
      if (!target.startsWith(`${own.dir}/`)) {
        v(`"${spec}" reaches outside ${own.dir}; import the owning package by name.`);
      }
      continue;
    }
    const owner = workspaces.find((w) => spec === w.name || spec.startsWith(`${w.name}/`));
    if (!owner || owner === own) continue;
    if (spec !== owner.name) {
      v(`"${spec}" is a deep import; use "${owner.name}" (its index is the public surface).`);
    }
    if (!own.dependsOn.includes(owner.name)) {
      v(`imports ${owner.name} without declaring it in ${own.dir}/package.json.`);
    }
  }
  return violations;
}

function checkPyImports(file: SourceFile, workspaces: readonly Workspace[]): Violation[] {
  const violations: Violation[] = [];
  const own = file.workspace;
  for (const module of pyImportModules(stripPyComments(file.text))) {
    const top = module.split(".")[0];
    const owner = workspaces.find((w) => w.module !== undefined && w.module === top);
    if (!owner || owner === own) continue;
    if (module !== top) {
      violations.push({
        rule: "import-boundary",
        severity: "error",
        path: file.path,
        message: `"${module}" is a deep import; use "${top}" (its __init__ is the public surface).`,
      });
    }
    if (!own.dependsOn.includes(owner.name)) {
      violations.push({
        rule: "import-boundary",
        severity: "error",
        path: file.path,
        message: `imports ${owner.name} without declaring it in ${own.dir}/pyproject.toml.`,
      });
    }
  }
  return violations;
}

export function checkImports(
  files: readonly SourceFile[],
  workspaces: readonly Workspace[],
): Violation[] {
  return files.flatMap((file) => {
    const ext = extension(file.path);
    if (ext === ".py") return checkPyImports(file, workspaces);
    if (TS_LIKE.has(ext)) return checkTsImports(file, workspaces);
    return [];
  });
}
