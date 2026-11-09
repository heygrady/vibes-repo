import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

/** Folders never scanned for imports: installs, builds, caches. */
const SKIPPED = new Set(["node_modules", "dist", "build", "coverage", "__pycache__"]);

/** A source file in a workspace: its folder-relative path and its text. */
export interface SourceFile {
  readonly path: string;
  readonly text: string;
}

/** Every file under `dir` (repo-relative to `root`) whose name passes `wanted`; dot folders skipped. */
export function sourceFiles(
  root: string,
  dir: string,
  wanted: (name: string) => boolean,
): SourceFile[] {
  const out: SourceFile[] = [];
  const walk = (rel: string): void => {
    let entries;
    try {
      entries = readdirSync(join(root, dir, rel), { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      if (e.name.startsWith(".")) continue;
      const path = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) {
        if (!SKIPPED.has(e.name)) walk(path);
      } else if (e.isFile() && wanted(e.name))
        out.push({ path, text: readFileSync(join(root, dir, path), "utf8") });
    }
  };
  walk("");
  return out;
}

/**
 * Dev context: a file that runs only while developing (tests, e2e, configs, scripts), whose
 * imports the root's dev tooling may satisfy. Code under `src/` is the package's contract.
 */
export function isDevContext(path: string): boolean {
  return !path.startsWith("src/");
}
