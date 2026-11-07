import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

export type WorkspaceKind = "app" | "package" | "tool" | "template";

/** A Yarn or uv workspace under apps/, packages/, tools/ or templates/. */
export interface Workspace {
  /** Repo-relative folder, e.g. `packages/db`. */
  readonly dir: string;
  readonly kind: WorkspaceKind;
  readonly language: "node" | "python";
  /** `@demo/db` or `demo-db`. */
  readonly name: string;
  /** Python import name (`demo_db`); undefined for node workspaces. */
  readonly module?: string;
  /** Names of the other workspaces it declares as dependencies. */
  readonly dependsOn: readonly string[];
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

function nodeWorkspace(dir: string, kind: WorkspaceKind, root: string): Workspace {
  const pkg = JSON.parse(readFileSync(join(root, dir, "package.json"), "utf8")) as {
    name: string;
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
    peerDependencies?: Record<string, string>;
  };
  const deps = { ...pkg.dependencies, ...pkg.devDependencies, ...pkg.peerDependencies };
  return { dir, kind, language: "node", name: pkg.name, dependsOn: Object.keys(deps) };
}

function pythonWorkspace(dir: string, kind: WorkspaceKind, root: string): Workspace {
  const toml = readFileSync(join(root, dir, "pyproject.toml"), "utf8");
  const name = /^name\s*=\s*"([^"]+)"/m.exec(toml)?.[1] ?? dir;
  return {
    dir,
    kind,
    language: "python",
    name,
    module: name.replaceAll("-", "_"),
    dependsOn: pyprojectDependencies(toml),
  };
}

export function findWorkspaces(root: string): Workspace[] {
  const found: Workspace[] = [];
  for (const [top, kind] of Object.entries(KINDS)) {
    if (!existsSync(join(root, top))) continue;
    for (const name of readdirSync(join(root, top)).toSorted()) {
      const dir = `${top}/${name}`;
      if (existsSync(join(root, dir, "package.json"))) found.push(nodeWorkspace(dir, kind, root));
      else if (existsSync(join(root, dir, "pyproject.toml")))
        found.push(pythonWorkspace(dir, kind, root));
    }
  }
  // Only dependencies on other workspaces matter here.
  const names = new Set(found.map((w) => w.name));
  return found.map((w) => ({ ...w, dependsOn: w.dependsOn.filter((d) => names.has(d)) }));
}
