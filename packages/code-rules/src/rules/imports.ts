import { existsSync } from "node:fs";
import { join, posix } from "node:path";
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

/**
 * `demo_db.names` is public when `demo_db`'s pyproject `[tool.vibes] exports` lists `names` (or
 * `names.*`, or a parent `x.*`); the top package itself always is. A `_`-prefixed part is private
 * whatever the list says (Python's own convention).
 */
export function isPyPublic(module: string, owner: Workspace): boolean {
  const [top, ...rest] = module.split(".");
  if (rest.length === 0 || top !== owner.module) return rest.length === 0;
  if (rest.some((part) => part.startsWith("_"))) return false;
  const path = rest.join(".");
  return (owner.pyExports ?? []).some((entry) =>
    entry.endsWith(".*")
      ? path === entry.slice(0, -2) || path.startsWith(entry.slice(0, -1))
      : path === entry,
  );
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
    if (!isPyPublic(module, owner)) {
      violations.push({
        rule: "import-boundary",
        severity: "error",
        path: file.path,
        message:
          `"${module}" is a deep import; use "${top}" or a module ${owner.dir}/pyproject.toml ` +
          "lists in [tool.vibes] exports (its public surface).",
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

/**
 * Each Python workspace's `[tool.vibes] exports` names a real module (`x.py`, `x/__init__.py`, or
 * for `x.*` the folder `x/`) under its import package, in the src layout or flat, and never a
 * `_`-prefixed one: a stale or private entry is an error, so the list stays the true surface.
 */
export function checkPyExports(root: string, workspaces: readonly Workspace[]): Violation[] {
  const violations: Violation[] = [];
  for (const w of workspaces) {
    if (!w.pyExports || !w.module) continue;
    const bases = [join(root, w.dir, "src", w.module), join(root, w.dir, w.module)];
    const base = bases.find((b) => existsSync(b));
    for (const entry of w.pyExports) {
      const wild = entry.endsWith(".*");
      const parts = (wild ? entry.slice(0, -2) : entry).split(".");
      const v = (message: string, key: string): void => {
        violations.push({
          rule: "import-boundary",
          severity: "error",
          path: `${w.dir}/pyproject.toml`,
          message,
          key,
        });
      };
      if (parts.some((part) => part === "" || part.startsWith("_"))) {
        v(
          `[tool.vibes] exports lists "${entry}": a private or empty module part is never public.`,
          `export-private ${entry}`,
        );
        continue;
      }
      const path = base ? join(base, ...parts) : undefined;
      const found =
        path !== undefined &&
        (wild
          ? existsSync(path)
          : existsSync(`${path}.py`) || existsSync(join(path, "__init__.py")));
      if (!found)
        v(
          `[tool.vibes] exports lists "${entry}", but ${w.module} has no such module.`,
          `export-missing ${entry}`,
        );
    }
  }
  return violations;
}
