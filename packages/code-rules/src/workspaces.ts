import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, posix } from "node:path";

export type WorkspaceKind = "app" | "package" | "tool" | "template";

/** The manifests a workspace can carry; `package.json` and `deno.json` may sit together. */
export const MANIFESTS: readonly string[] = ["package.json", "pyproject.toml", "deno.json"];

/**
 * A Yarn, uv or Deno workspace under apps/, packages/, tools/ or templates/; or a folder there with
 * no manifest at all (`language: "none"`), whose files the per-file rules still see.
 */
export interface Workspace {
  /** Repo-relative folder, e.g. `packages/db`. */
  readonly dir: string;
  readonly kind: WorkspaceKind;
  /** `deno` when `deno.json` is its only TS manifest; `none` when it has no manifest. */
  readonly language: "node" | "deno" | "python" | "none";
  /** `@demo/db` or `demo-db`; the folder for a manifest-less one. */
  readonly name: string;
  /** Python import name (`demo_db`); undefined for TS workspaces. */
  readonly module?: string;
  /** The name TS code imports it by, when it is not `name` (a Python workspace with a `deno.json`). */
  readonly specifier?: string;
  /**
   * `package.json` and `deno.json` `exports`, subpath -> repo-relative target (`./join` ->
   * `packages/x/join.ts`). `.` is the entry; any other key is a public subpath, not a deep import.
   */
  readonly exports?: Readonly<Record<string, string>>;
  /**
   * A Python workspace's public modules, from pyproject `[tool.vibes] exports`: module paths
   * under its import name (`names`, `roster_tables.values`), or `x.*` for the subpackage `x` and
   * everything under it. Its `__init__` is always public; any other submodule is a deep import,
   * and a module with a `_`-prefixed part is never public. The Python twin of `exports` above.
   */
  readonly pyExports?: readonly string[];
  /** The manifests found in the folder. */
  readonly manifests?: readonly string[];
  /** Names of the other workspaces it declares as dependencies. */
  readonly dependsOn: readonly string[];
  /**
   * The package kind its manifest records (`package.json` `"vibes": { "kind": ... }`, pyproject
   * `[tool.vibes] kind`), such as `ts-cli`; not `kind`, which is the folder it sits in. Read here
   * because code-rules depends on nothing; pkg-doctor owns the kinds and their check.
   */
  readonly packageKind?: string;
}

const KINDS: Readonly<Record<string, WorkspaceKind>> = {
  apps: "app",
  packages: "package",
  tools: "tool",
  templates: "template",
};

/** Requirement strings from a `[project]` `dependencies = [...]` array, reduced to names. */
export function pyprojectDependencies(toml: string): string[] {
  const project = /^\[project\]\s*$([\s\S]*?)(?=^\[|$(?![\s\S]))/m.exec(toml)?.[1] ?? "";
  // Quoted strings are skipped whole: extras like `psycopg[binary]` contain brackets.
  const list = /^dependencies\s*=\s*\[((?:"[^"]*"|[^\]"])*)\]/m.exec(project)?.[1] ?? "";
  return [...list.matchAll(/"([A-Za-z0-9._-]+)/g)].map((m) => m[1] ?? "");
}

interface DenoJson {
  name?: string;
  exports?: string | Record<string, string>;
}

function readJson<T>(root: string, path: string): T {
  return JSON.parse(readFileSync(join(root, path), "utf8")) as T;
}

/** `deno.json` `exports`, a string or a map, as subpath -> repo-relative file. */
export function denoExports(dir: string, deno: DenoJson): Record<string, string> {
  const raw = typeof deno.exports === "string" ? { ".": deno.exports } : (deno.exports ?? {});
  return Object.fromEntries(
    Object.entries(raw).map(([key, target]) => [key, posix.normalize(posix.join(dir, target))]),
  );
}

/**
 * `package.json` `exports` as subpath -> repo-relative file: a string, a subpath map, or a
 * conditions object (`import`, then `default`, then the first string found). Keys that are not
 * subpaths (a top-level conditions map) describe `.`.
 */
export function packageExports(dir: string, exports: unknown): Record<string, string> {
  const target = (value: unknown): string | undefined => {
    if (typeof value === "string") return value;
    if (!value || typeof value !== "object") return undefined;
    const conditions = value as Record<string, unknown>;
    for (const key of ["import", "default"]) {
      const found = target(conditions[key]);
      if (found) return found;
    }
    for (const nested of Object.values(conditions)) {
      const found = target(nested);
      if (found) return found;
    }
    return undefined;
  };
  if (exports === undefined || exports === null) return {};
  const map =
    typeof exports === "object" && Object.keys(exports).every((key) => key.startsWith("."))
      ? (exports as Record<string, unknown>)
      : { ".": exports };
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(map)) {
    const file = target(value);
    if (file) out[key] = posix.normalize(posix.join(dir, file));
  }
  return out;
}

function nodeWorkspace(dir: string, kind: WorkspaceKind, root: string): Workspace {
  const pkg = readJson<{
    name: string;
    exports?: unknown;
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
    peerDependencies?: Record<string, string>;
    vibes?: { kind?: unknown };
  }>(root, `${dir}/package.json`);
  const deps = { ...pkg.dependencies, ...pkg.devDependencies, ...pkg.peerDependencies };
  const packageKind = typeof pkg.vibes?.kind === "string" ? pkg.vibes.kind : undefined;
  const exports = packageExports(dir, pkg.exports);
  const base = { dir, kind, language: "node" as const, name: pkg.name };
  return {
    ...base,
    dependsOn: Object.keys(deps),
    ...(Object.keys(exports).length > 0 && { exports }),
    ...(packageKind && { packageKind }),
  };
}

function vibesTable(toml: string): string {
  return /^\[tool\.vibes\][ \t]*$([\s\S]*?)(?=^\[|$(?![\s\S]))/m.exec(toml)?.[1] ?? "";
}

/** `[tool.vibes] kind = "..."`, the kind a pyproject records. */
export function pyprojectKind(toml: string): string | undefined {
  return /^kind\s*=\s*"([^"]*)"/m.exec(vibesTable(toml))?.[1];
}

/** `[tool.vibes] exports = ["names", "roster_tables.*"]`, the public modules a pyproject declares. */
export function pyprojectExports(toml: string): string[] | undefined {
  const list = /^exports\s*=\s*\[([\s\S]*?)\]/m.exec(vibesTable(toml))?.[1];
  if (list === undefined) return undefined;
  return [...list.replaceAll(/#.*$/gm, "").matchAll(/"([^"]+)"/g)].map((m) => m[1] ?? "");
}

function pythonWorkspace(dir: string, kind: WorkspaceKind, root: string): Workspace {
  const toml = readFileSync(join(root, dir, "pyproject.toml"), "utf8");
  const name = /^name\s*=\s*"([^"]+)"/m.exec(toml)?.[1] ?? dir;
  const packageKind = pyprojectKind(toml);
  const pyExports = pyprojectExports(toml);
  return {
    dir,
    kind,
    language: "python",
    name,
    module: name.replaceAll("-", "_"),
    dependsOn: pyprojectDependencies(toml),
    ...(packageKind && { packageKind }),
    ...(pyExports && { pyExports }),
  };
}

function workspaceAt(dir: string, kind: WorkspaceKind, root: string): Workspace {
  const manifests = MANIFESTS.filter((m) => existsSync(join(root, dir, m)));
  const deno = manifests.includes("deno.json")
    ? readJson<DenoJson>(root, `${dir}/deno.json`)
    : undefined;
  // A Deno member declares no dependencies (members resolve each other by name): see
  // importsDeclareDeps. A folder with no manifest still has files the per-file rules check.
  const base: Workspace = manifests.includes("package.json")
    ? nodeWorkspace(dir, kind, root)
    : manifests.includes("pyproject.toml")
      ? pythonWorkspace(dir, kind, root)
      : deno
        ? { dir, kind, language: "deno", name: deno.name ?? dir, dependsOn: [] }
        : { dir, kind, language: "none", name: dir, dependsOn: [] };
  if (!deno) return { ...base, manifests };
  const specifier = base.language === "python" && deno.name ? deno.name : undefined;
  const exports = { ...base.exports, ...denoExports(dir, deno) };
  return { ...base, manifests, exports, ...(specifier && { specifier }) };
}

export function findWorkspaces(root: string): Workspace[] {
  const found: Workspace[] = [];
  for (const [top, kind] of Object.entries(KINDS)) {
    if (!existsSync(join(root, top))) continue;
    for (const name of readdirSync(join(root, top)).toSorted()) {
      const dir = `${top}/${name}`;
      if (name.startsWith(".") || !statSync(join(root, dir)).isDirectory()) continue;
      found.push(workspaceAt(dir, kind, root));
    }
  }
  // Only dependencies on other workspaces matter here.
  const names = new Set(found.map((w) => w.name));
  return found.map((w) => ({ ...w, dependsOn: w.dependsOn.filter((d) => names.has(d)) }));
}

/** The name TS code imports a workspace by. */
export function specifierOf(w: Workspace): string {
  return w.specifier ?? w.name;
}

/** Its TS manifest is `deno.json` alone, so its imports are its dependency list. */
export function importsDeclareDeps(w: Workspace): boolean {
  const manifests = w.manifests ?? [];
  return manifests.includes("deno.json") && !manifests.includes("package.json");
}

/** The workspace a repo-relative path belongs to, if any. */
export function workspaceOf(path: string, workspaces: readonly Workspace[]): Workspace | undefined {
  return workspaces.find((w) => path === w.dir || path.startsWith(`${w.dir}/`));
}
