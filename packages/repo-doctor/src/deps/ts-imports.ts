import { builtinModules } from "node:module";
import { isDevContext, sourceFiles } from "./files.ts";

const CODE = /\.(?:[cm]?[jt]sx?|astro|vue|svelte)$/;
// Statements start a line, so code quoted inside a one-line string is not read as an import.
const SPECIFIERS = [
  /^[ \t]*(?:import|export)\b[^"'`;]*?\bfrom\s*["']([^"'\n]+)["']/gm,
  /^[ \t]*import\s*["']([^"'\n]+)["']/gm,
  /\bimport\s*\(\s*["']([^"'\n]+)["']\s*\)/g,
  /\brequire\s*\(\s*["']([^"'\n]+)["']\s*\)/g,
  /^\/\/\/\s*<reference\s+types=["']([^"']+)["']/gm,
];
const BUILTINS = new Set(builtinModules);

/** The package a bare specifier names (`@a/b/c` -> `@a/b`, `x/y` -> `x`), or nothing for relative, builtin and protocol specifiers. */
export function packageOf(specifier: string): string | undefined {
  if (/^[./#~]/.test(specifier) || specifier.includes(":")) return undefined;
  const parts = specifier.split("/");
  const name = specifier.startsWith("@") ? parts.slice(0, 2).join("/") : (parts[0] ?? "");
  if (!name || BUILTINS.has(name)) return undefined;
  return name;
}

/** What a TS workspace imports: package -> whether any import of it is in runtime code (`src/`). */
export interface TsImports {
  readonly packages: Map<string, { runtime: boolean }>;
  /** Some file imports a Node builtin (`node:fs`, `fs`): what `@types/node` is for. */
  readonly usesNode: boolean;
}

export function tsImports(root: string, dir: string): TsImports {
  const packages = new Map<string, { runtime: boolean }>();
  let usesNode = false;
  for (const file of sourceFiles(root, dir, (n) => CODE.test(n))) {
    const runtime = !isDevContext(file.path);
    for (const re of SPECIFIERS)
      for (const m of file.text.matchAll(re)) {
        const spec = m[1] ?? "";
        if (spec.startsWith("node:") || BUILTINS.has(spec.split("/")[0] ?? "")) usesNode = true;
        const name = packageOf(spec);
        if (!name) continue;
        const seen = packages.get(name);
        packages.set(name, { runtime: (seen?.runtime ?? false) || runtime });
      }
  }
  return { packages, usesNode };
}
