import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, normalize, relative } from "node:path";
import { readText, type WorkspaceDir } from "@heygrady/repo-doctor";
import type { Finding } from "../finding.ts";
import type { PackageJson } from "./node.ts";

/** The source files a manifest's `bin` names (a string or a map), under the workspace. */
function binFiles(pkg: PackageJson): string[] {
  const bin = (pkg as { bin?: string | Record<string, string> }).bin;
  const all = typeof bin === "string" ? [bin] : Object.values(bin ?? {});
  return all.filter((b) => /\.[cm]?tsx?$/.test(b)).map((b) => normalize(b));
}

function sourceFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.[cm]?tsx?$/.test(name) ? [path] : [];
  });
}

const SPECIFIER = /(?:\bfrom\s*|\bimport\s*\(?\s*)["'](\.{1,2}\/[^"']+)["']/g;

/** The relative specifiers a file imports or re-exports, resolved, without extension. */
function importsOf(file: string): string[] {
  const text = readFileSync(file, "utf8");
  return [...text.matchAll(SPECIFIER)].map((m) =>
    join(dirname(file), m[1]!).replace(/\.[cm]?[jt]sx?$/, ""),
  );
}

/**
 * `bin-entry` (error): a bin's source file that another source file imports. The build then
 * puts the bin's module, with its `if (import.meta.main)` guard, in a shared chunk, and the
 * published `dist/cli.js` only re-exports it: the guard is false and the command prints nothing
 * and exits 0 (repo-doctor 0.11.0). The bin stays a thin file that runs `main` from a module the
 * index exports (`src/main.ts`).
 */
export function checkBinEntry(root: string, w: WorkspaceDir): Finding[] {
  if (!w.hasPackageJson || w.hasPyproject) return [];
  const pkg = JSON.parse(readText(root, `${w.dir}/package.json`)) as PackageJson;
  const base = join(root, w.dir);
  const files = sourceFiles(join(base, "src"));
  return binFiles(pkg).flatMap((bin) => {
    const target = join(base, bin).replace(/\.[cm]?tsx?$/, "");
    const by = files.filter((f) => f !== join(base, bin) && importsOf(f).includes(target));
    return by.length === 0
      ? []
      : [
          {
            rule: "bin-entry" as const,
            severity: "error" as const,
            path: w.dir,
            key: bin,
            message: `the bin ${bin} is imported by ${by.map((f) => relative(base, f)).join(", ")}: the build moves its import.meta.main guard into a shared chunk and the published bin does nothing. Keep the bin a thin file that runs main from src/main.ts (cli-feature skill)`,
            fixable: false,
          },
        ];
  });
}
