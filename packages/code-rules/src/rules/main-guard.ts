import { existsSync, readFileSync } from "node:fs";
import { join, posix } from "node:path";
import { stripPyComments, stripTsComments } from "../syntax.ts";
import type { Violation } from "../violation.ts";
import type { Workspace } from "../workspaces.ts";

const TS_GUARD = /\bimport\.meta\.main\b|\brequire\.main\s*===?\s*module\b/;
const PY_GUARD = /^if\s+__name__\s*==\s*["']__main__["']\s*:/m;

function read(root: string, path: string): string | undefined {
  const full = join(root, path);
  return existsSync(full) ? readFileSync(full, "utf8") : undefined;
}

/** Repo-relative files a `package.json` `bin` (a string or a map) names. */
function binFiles(root: string, ws: Workspace): string[] {
  const text = read(root, `${ws.dir}/package.json`);
  if (!text) return [];
  let bin: unknown;
  try {
    bin = (JSON.parse(text) as { bin?: unknown }).bin;
  } catch {
    return [];
  }
  const paths =
    typeof bin === "string"
      ? [bin]
      : bin && typeof bin === "object"
        ? Object.values(bin).filter((p): p is string => typeof p === "string")
        : [];
  return paths.map((p) => posix.join(ws.dir, p));
}

/** Repo-relative modules a pyproject's `[project.scripts]` names (`pkg.cli:main` -> `src/pkg/cli.py`). */
function scriptFiles(root: string, ws: Workspace): string[] {
  const text = read(root, `${ws.dir}/pyproject.toml`) ?? "";
  const body = /^\[project\.scripts\][ \t]*$([\s\S]*?)(?=^\[|$(?![\s\S]))/m.exec(text)?.[1] ?? "";
  const files: string[] = [];
  for (const m of body.matchAll(/^\s*[^#=\s]+\s*=\s*["']([A-Za-z0-9_.]+)(?::[^"']*)?["']/gm)) {
    const parts = (m[1] ?? "").split(".");
    const found = ["src/", ""]
      .flatMap((base) => [`${base}${parts.join("/")}.py`, `${base}${parts.join("/")}/__init__.py`])
      .map((inner) => posix.join(ws.dir, inner))
      .find((path) => existsSync(join(root, path)));
    if (found) files.push(found);
  }
  return files;
}

/**
 * `main-guard`, a warning: a CLI entry (a `bin` file, a `[project.scripts]` module) must do its
 * work behind `if (import.meta.main)` or `if __name__ == "__main__":`, so importing it (a load
 * check, a test) runs nothing; one without the guard once overwrote archive data on import. An
 * entry file that is not there is left to the tools that run it.
 */
export function checkMainGuard(root: string, workspaces: readonly Workspace[]): Violation[] {
  const violations: Violation[] = [];
  for (const ws of workspaces) {
    for (const path of new Set(binFiles(root, ws))) {
      const text = read(root, path);
      if (text === undefined || /\.(?:cjs|sh)$|^[^.]*$/.test(posix.basename(path))) continue;
      if (!TS_GUARD.test(stripTsComments(text, { blankStrings: true })))
        violations.push({
          rule: "main-guard",
          severity: "warning",
          path,
          key: "bin",
          message:
            "a bin entry with no `if (import.meta.main)` guard runs its work when imported; put the call behind the guard (cli-feature skill).",
        });
    }
    for (const path of new Set(scriptFiles(root, ws))) {
      if (!PY_GUARD.test(stripPyComments(read(root, path) ?? "")))
        violations.push({
          rule: "main-guard",
          severity: "warning",
          path,
          key: "scripts",
          message:
            'a [project.scripts] module with no `if __name__ == "__main__":` guard; keep its work in functions and add the guard, so importing it runs nothing (cli-feature skill).',
        });
    }
  }
  return violations;
}
