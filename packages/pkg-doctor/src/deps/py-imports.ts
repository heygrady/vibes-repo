import { isDevContext, sourceFiles } from "@heygrady/repo-doctor";
import { PY_STDLIB } from "./py-stdlib.ts";

const IMPORT = /^[ \t]*import[ \t]+([\w. \t,]+?)[ \t]*(?:#.*)?$/gm;
const FROM = /^[ \t]*from[ \t]+([\w.]+)[ \t]+import\b/gm;

/** The top-level modules a line of Python names (`import a.b as c, d` -> `a`, `d`). */
function importNames(list: string): string[] {
  return list
    .split(",")
    .map((part) => part.trim().split(/[ \t]+/)[0] ?? "")
    .map((dotted) => dotted.split(".")[0] ?? "")
    .filter(Boolean);
}

/** What a uv member imports, beyond the standard library and its own modules. */
export interface PyImports {
  /** Top-level module -> whether any import of it is in runtime code (`src/`). */
  readonly modules: Map<string, { runtime: boolean }>;
}

/**
 * The imports of every `.py` file in the member. Its own modules (`src/<module>`, a top-level
 * script or folder, a module beside the importing file such as a tests helper) and the standard
 * library are left out; relative imports never name a package.
 */
export function pyImports(root: string, dir: string): PyImports {
  const files = sourceFiles(root, dir, (n) => n.endsWith(".py"));
  // Top-level modules: under src/, and at the member's own root (a virtual member's scripts).
  const top = new Set<string>();
  // Per folder, the modules beside a file there (a script's or a test's sibling imports).
  const beside = new Map<string, Set<string>>();
  for (const f of files) {
    const parts = f.path.replace(/\.py$/, "").split("/");
    top.add((parts[0] === "src" ? parts[1] : parts[0]) ?? "");
    for (let i = 1; i < parts.length; i++) {
      const folder = parts.slice(0, i - 1).join("/");
      const set = beside.get(folder) ?? new Set<string>();
      set.add(parts[i - 1] ?? "");
      beside.set(folder, set);
    }
    const folder = parts.slice(0, -1).join("/");
    const set = beside.get(folder) ?? new Set<string>();
    set.add(parts.at(-1) ?? "");
    beside.set(folder, set);
  }
  const modules = new Map<string, { runtime: boolean }>();
  for (const file of files) {
    const here = beside.get(file.path.split("/").slice(0, -1).join("/")) ?? new Set<string>();
    const local = (name: string): boolean => top.has(name) || here.has(name);
    const runtime = !isDevContext(file.path) && !file.path.endsWith("conftest.py");
    // Docstrings and scripts quoted for another interpreter are not this member's imports.
    const code = file.text.replaceAll(/"""[\s\S]*?"""|'''[\s\S]*?'''/g, "");
    const names = [
      ...[...code.matchAll(IMPORT)].flatMap((m) => importNames(m[1] ?? "")),
      ...[...code.matchAll(FROM)].map((m) => (m[1] ?? "").split(".")[0] ?? ""),
    ];
    for (const name of names) {
      if (!name || PY_STDLIB.has(name) || local(name)) continue;
      const seen = modules.get(name);
      modules.set(name, { runtime: (seen?.runtime ?? false) || runtime });
    }
  }
  return { modules };
}
