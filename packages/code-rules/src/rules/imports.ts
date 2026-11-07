import { posix } from "node:path";
import { extension, type SourceFile } from "../sources.ts";
import { pyImportModules, stripPyComments, tsImportSpecifiers } from "../syntax.ts";
import type { Violation } from "../violation.ts";
import { importsDeclareDeps, specifierOf, type Workspace } from "../workspaces.ts";

const TS_LIKE = new Set([".ts", ".tsx", ".mts", ".js", ".mjs", ".astro"]);

/** No manifest to declare in: a Deno member (members resolve by name) or a manifest-less folder. */
function declaresByImport(w: Workspace): boolean {
  return w.language === "none" || importsDeclareDeps(w);
}

/** `@x/y/join` is public when `deno.json` exports `./join`; any other subpath is a deep import. */
function isPublic(spec: string, owner: Workspace): boolean {
  const name = specifierOf(owner);
  if (spec === name) return true;
  return owner.exports?.[`.${spec.slice(name.length)}`] !== undefined;
}

function tsOwner(spec: string, workspaces: readonly Workspace[]): Workspace | undefined {
  return workspaces.find((w) => {
    const name = specifierOf(w);
    return spec === name || spec.startsWith(`${name}/`);
  });
}

function pyOwner(module: string, workspaces: readonly Workspace[]): Workspace | undefined {
  const top = module.split(".")[0];
  return workspaces.find((w) => w.module !== undefined && w.module === top);
}

function checkTsImports(file: SourceFile, workspaces: readonly Workspace[]): Violation[] {
  const violations: Violation[] = [];
  const v = (message: string, key: string): void => {
    violations.push({ rule: "import-boundary", severity: "error", path: file.path, message, key });
  };
  const own = file.workspace;
  for (const spec of tsImportSpecifiers(file.text)) {
    if (spec.startsWith(".")) {
      const target = posix.normalize(posix.join(posix.dirname(file.path), spec));
      if (!target.startsWith(`${own.dir}/`))
        v(
          `"${spec}" reaches outside ${own.dir}; import the owning package by name.`,
          `outside ${spec}`,
        );
      continue;
    }
    const owner = tsOwner(spec, workspaces);
    if (!owner || owner.dir === own.dir) continue;
    if (!isPublic(spec, owner))
      v(
        `"${spec}" is a deep import; use "${specifierOf(owner)}" (its index is the public surface).`,
        `deep ${spec}`,
      );
    if (!declaresByImport(own) && !own.dependsOn.includes(owner.name))
      v(
        `imports ${owner.name} without declaring it in ${own.dir}/package.json.`,
        `undeclared ${owner.name}`,
      );
  }
  return violations;
}

function checkPyImports(file: SourceFile, workspaces: readonly Workspace[]): Violation[] {
  const violations: Violation[] = [];
  const own = file.workspace;
  for (const module of pyImportModules(stripPyComments(file.text))) {
    const owner = pyOwner(module, workspaces);
    if (!owner || owner.dir === own.dir) continue;
    const top = module.split(".")[0];
    if (module !== top) {
      violations.push({
        rule: "import-boundary",
        severity: "error",
        path: file.path,
        message: `"${module}" is a deep import; use "${top}" (its __init__ is the public surface).`,
        key: `deep ${module}`,
      });
    }
    if (own.language !== "none" && !own.dependsOn.includes(owner.name)) {
      violations.push({
        rule: "import-boundary",
        severity: "error",
        path: file.path,
        message: `imports ${owner.name} without declaring it in ${own.dir}/pyproject.toml.`,
        key: `undeclared ${owner.name}`,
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

/**
 * Workspaces with no manifest to declare dependencies in (Deno members, manifest-less folders)
 * depend on what their files import, so dependency-direction still sees them.
 */
export function withImportedDependencies(
  workspaces: readonly Workspace[],
  files: readonly SourceFile[],
): Workspace[] {
  const imported = new Map<string, Set<string>>();
  for (const file of files) {
    const own = file.workspace;
    if (!declaresByImport(own)) continue;
    const ext = extension(file.path);
    const owners =
      ext === ".py"
        ? pyImportModules(stripPyComments(file.text)).map((m) => pyOwner(m, workspaces))
        : TS_LIKE.has(ext)
          ? tsImportSpecifiers(file.text).map((s) => tsOwner(s, workspaces))
          : [];
    const set = imported.get(own.dir) ?? new Set<string>();
    for (const owner of owners) if (owner && owner.dir !== own.dir) set.add(owner.name);
    imported.set(own.dir, set);
  }
  return workspaces.map((w) => {
    const extra = imported.get(w.dir);
    return extra ? { ...w, dependsOn: [...new Set([...w.dependsOn, ...extra])].toSorted() } : w;
  });
}
