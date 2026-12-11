import { existsSync, lstatSync, readFileSync, readlinkSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, isAbsolute, join, normalize, resolve } from "node:path";

/** What a repo declares: the live-data roots and the optional baseline file. */
export interface Declaration {
  roots: string[];
  baseline?: string;
  /** Where it was read: `pyproject.toml` or `vitest provide`. */
  source: string;
}

/** The keys a Vitest config may `provide` when the repo has no pyproject declaration. */
export const ROOTS = "live_data_roots";
export const BASELINE = "live_data_baseline";
const TABLE = "[tool.pytest.ini_options]";

/**
 * The repo's one declaration. Python's guard reads `[tool.pytest.ini_options]` in the root
 * `pyproject.toml`; so does this one, so the roots live in one place. A repo with no pyproject
 * declaration may `provide` the same keys in its Vitest config. Both at once is an error: two
 * homes for one list drift.
 */
export function readDeclaration(
  root: string,
  provided: { roots?: unknown; baseline?: unknown } = {},
): Declaration | undefined {
  const fromToml = readPyproject(join(root, "pyproject.toml"));
  const providedRoots = provided.roots;
  if (providedRoots !== undefined) {
    if (fromToml?.roots)
      throw new Error(
        `live data: ${ROOTS} is declared in pyproject.toml and in the Vitest config's provide; keep one (pyproject.toml when the repo has one)`,
      );
    if (!Array.isArray(providedRoots) || !providedRoots.every((r) => typeof r === "string"))
      throw new Error(`live data: provide.${ROOTS} must be a list of strings`);
    const baseline = provided.baseline;
    if (baseline !== undefined && typeof baseline !== "string")
      throw new Error(`live data: provide.${BASELINE} must be a string`);
    return { roots: providedRoots, baseline, source: "vitest provide" };
  }
  if (!fromToml?.roots) return undefined;
  return { roots: fromToml.roots, baseline: fromToml.baseline, source: "pyproject.toml" };
}

/** The two keys from `[tool.pytest.ini_options]`, or undefined when the file or table is absent. */
export function readPyproject(path: string): { roots?: string[]; baseline?: string } | undefined {
  if (!existsSync(path)) return undefined;
  return parsePytestTable(readFileSync(path, "utf8"));
}

/**
 * Just enough TOML for the two keys: a basic or literal string, or an array of them (one line or
 * several, with comments). Anything else under those keys is an error, never a silent skip.
 */
export function parsePytestTable(text: string): { roots?: string[]; baseline?: string } {
  const out: { roots?: string[]; baseline?: string } = {};
  let inTable = false;
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!.trim();
    if (line.startsWith("[")) {
      inTable = line.replace(/\s+/g, "") === TABLE.replace(/\s+/g, "");
      continue;
    }
    if (!inTable) continue;
    const match = /^([A-Za-z0-9_-]+)\s*=\s*(.*)$/.exec(line);
    if (!match || (match[1] !== ROOTS && match[1] !== BASELINE)) continue;
    let value = match[2]!;
    if (match[1] === ROOTS) {
      while (!closes(value) && i + 1 < lines.length) value += "\n" + lines[++i];
      out.roots = parseArray(value);
    } else {
      const strings = scanStrings(value);
      if (strings.length !== 1) throw new Error(`live data: ${BASELINE} must be one string`);
      out.baseline = strings[0];
    }
  }
  return out;
}

function closes(value: string): boolean {
  let depth = 0;
  for (const token of tokens(value)) {
    if (token === "[") depth++;
    else if (token === "]") depth--;
  }
  return depth <= 0;
}

function parseArray(value: string): string[] {
  const all = tokens(value);
  if (all[0] !== "[" || all.at(-1) !== "]")
    throw new Error(`live data: ${ROOTS} must be an array of strings`);
  return scanStrings(value);
}

function scanStrings(value: string): string[] {
  return tokens(value)
    .filter((t) => t.startsWith('"') || t.startsWith("'"))
    .map((t) => (t.startsWith("'") ? t.slice(1, -1) : (JSON.parse(t) as string)));
}

/** Brackets, commas and quoted strings; a `#` outside a string ends the line. */
function tokens(value: string): string[] {
  const out: string[] = [];
  const re = /"(?:[^"\\\n]|\\.)*"|'[^'\n]*'|#[^\n]*|[[\],]|\S/g;
  for (const m of value.matchAll(re)) {
    const t = m[0];
    if (t.startsWith("#")) continue;
    if (t === "," || t === "[" || t === "]" || t.startsWith('"') || t.startsWith("'")) out.push(t);
    else throw new Error(`live data: unexpected ${JSON.stringify(t)} in ${ROOTS}`);
  }
  return out;
}

/**
 * The absolute prefixes the roots name, as Python's guard computes them: `~` and `$VAR` expand, a
 * root whose variable is unset is skipped, a relative root resolves from the repo root, and a root
 * that is a symlink also names its target (read from the link, never by touching the drive).
 */
export function rootPrefixes(
  root: string,
  roots: string[],
  env: NodeJS.ProcessEnv = process.env,
): string[] {
  const prefixes = new Set<string>();
  for (const raw of roots) {
    let path = raw.replace(/^~(?=$|\/)/, homedir());
    let unset = false;
    path = path.replace(
      /\$(\w+)|\$\{(\w+)\}/g,
      (_, a: string | undefined, b: string | undefined) => {
        const value = env[(a ?? b)!];
        if (value === undefined || value === "") unset = true;
        return value ?? "";
      },
    );
    if (unset) continue;
    const absolute = normalize(isAbsolute(path) ? path : resolve(root, path));
    prefixes.add(stripSlash(absolute));
    const target = linkTarget(absolute);
    if (target) prefixes.add(stripSlash(normalize(resolve(dirname(absolute), target))));
  }
  return [...prefixes].sort();
}

function linkTarget(path: string): string | undefined {
  try {
    return lstatSync(path).isSymbolicLink() ? readlinkSync(path) : undefined;
  } catch {
    return undefined; // a root that does not exist here names nothing to follow
  }
}

function stripSlash(path: string): string {
  return path.length > 1 && path.endsWith("/") ? path.slice(0, -1) : path;
}

/** The baseline's test ids: one a line, `#` comments and blank lines skipped. */
export function readBaseline(root: string, name: string | undefined): Set<string> {
  const ids = new Set<string>();
  if (!name) return ids;
  const path = resolve(root, name);
  if (!existsSync(path)) return ids;
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const id = line.trim();
    if (id && !id.startsWith("#")) ids.add(id);
  }
  return ids;
}
