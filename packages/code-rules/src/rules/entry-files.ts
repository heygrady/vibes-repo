import { stripPyComments, stripTsComments } from "../syntax.ts";
import { baseName, extension, type SourceFile } from "../sources.ts";
import type { Violation } from "../violation.ts";
import type { Workspace } from "../workspaces.ts";

const TS_EXTENSIONS = new Set([".ts", ".tsx", ".mts", ".js", ".mjs"]);

const REEXPORT =
  /\bexport\s+(?:type\s+)?(?:\*(?:\s+as\s+\w+)?|\{[^}]*\})\s*from\s*["'][^"']+["']\s*;?/g;
const IMPORT_STATEMENT = /\bimport\s+(?:type\s+)?[^;]*?\s*from\s*["'][^"']+["']\s*;?/g;
const STAR_EXPORT = /\bexport\s+\*\s+from\b/;
const LOCAL_EXPORT_LIST = /\bexport\s+(?:type\s+)?\{([^}]*)\}\s*(?!\s*from)/g;

/**
 * `index.ts` and `__init__.py` gather a domain; nothing else does, except `mod.ts` in a
 * workspace with a `deno.json` (the Deno convention).
 */
export function isEntryFile(path: string, workspace?: Workspace): boolean {
  const ext = extension(path);
  if (ext === ".py") return baseName(path) === "__init__";
  if (!TS_EXTENSIONS.has(ext)) return false;
  const deno = workspace?.manifests?.includes("deno.json") ?? false;
  return baseName(path) === "index" || (deno && baseName(path) === "mod");
}

/** Local names bound by import statements (`a`, `b` in `import a, { x as b } from "m"`). */
function importedNames(code: string): Set<string> {
  const names = new Set<string>();
  for (const m of code.matchAll(/\bimport\s+(?:type\s+)?([^;]*?)\s+from\s*["']/g)) {
    const clause = m[1] ?? "";
    const braces = /\{([^}]*)\}/.exec(clause)?.[1] ?? "";
    for (const part of braces.split(",")) {
      const local = part
        .trim()
        .replace(/^type\s+/, "")
        .split(/\s+as\s+/)
        .at(-1)
        ?.trim();
      if (local) names.add(local);
    }
    const outside = clause.replace(/\{[^}]*\}/, "");
    for (const part of outside.split(",")) {
      const local = part.trim().replace(/^\*\s+as\s+/, "");
      if (/^\w+$/.test(local)) names.add(local);
    }
  }
  return names;
}

function checkTs(file: SourceFile): Violation[] {
  const code = stripTsComments(file.text, { blankStrings: true });
  const violations: Violation[] = [];
  const v = (message: string, key: string): void => {
    violations.push({ rule: "re-exports", severity: "warning", path: file.path, message, key });
  };
  if (STAR_EXPORT.test(code)) {
    v("`export * from` hides the surface; name each export.", "star");
  }
  if (isEntryFile(file.path, file.workspace)) {
    const rest = code
      .replaceAll(REEXPORT, "")
      .replaceAll(IMPORT_STATEMENT, "")
      .replaceAll(LOCAL_EXPORT_LIST, "")
      .replaceAll(";", "")
      .trim();
    if (rest.length > 0) {
      v(
        "index file holds code beyond imports and exports; move it into a module named for what it does.",
        "entry-code",
      );
    }
    return violations;
  }
  if (REEXPORT.test(code)) {
    v("re-exports belong in index.ts only; import from the owning module instead.", "reexport");
  }
  REEXPORT.lastIndex = 0;
  const imported = importedNames(code);
  for (const m of code.matchAll(LOCAL_EXPORT_LIST)) {
    const forwarded = (m[1] ?? "")
      .split(",")
      .map(
        (part) =>
          part
            .trim()
            .replace(/^type\s+/, "")
            .split(/\s+as\s+/)[0]
            ?.trim() ?? "",
      )
      .filter((name) => imported.has(name));
    if (forwarded.length > 0) {
      v(
        `re-exports imported ${forwarded.join(", ")}; callers should import the owner.`,
        `forwarded ${forwarded.join(",")}`,
      );
    }
  }
  return violations;
}

const PY_ALLOWED = [
  /^from\s+[\w.]+\s+import\s*\([^)]*\)/gm,
  /^from\s+[\w.]+\s+import\s+[^\n(]+$/gm,
  /^import\s+[^\n]+$/gm,
  /^__all__\s*=\s*[[(][^\])]*[\])]/gm,
];

function checkPy(file: SourceFile): Violation[] {
  if (!isEntryFile(file.path)) return [];
  let rest = stripPyComments(file.text);
  for (const re of PY_ALLOWED) rest = rest.replaceAll(re, "");
  if (rest.trim().length === 0) return [];
  return [
    {
      rule: "re-exports",
      severity: "warning",
      path: file.path,
      message: "__init__.py holds code beyond imports and __all__; move it into a named module.",
      key: "entry-code",
    },
  ];
}

export function checkEntryFiles(files: readonly SourceFile[]): Violation[] {
  return files.flatMap((file) => {
    const ext = extension(file.path);
    if (ext === ".py") return checkPy(file);
    if (TS_EXTENSIONS.has(ext)) return checkTs(file);
    return [];
  });
}
