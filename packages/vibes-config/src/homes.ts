import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, join } from "node:path";

/**
 * Keys that belong in another file. `vibes.json` points at these homes and never copies them;
 * the schema refuses unknown keys anyway, and this says where the thing lives instead.
 */
export const NATURAL_HOMES: Readonly<Record<string, string>> = {
  name: "package.json (the root name) and pyproject.toml [project]",
  version: "package.json and pyproject.toml, set only by vibes-publish version",
  scripts: "package.json scripts (the command contract: toolchain skill)",
  workspaces: "package.json workspaces and pyproject.toml [tool.uv.workspace]",
  dependencies: "package.json and pyproject.toml",
  devDependencies: "package.json",
  resolutions: "package.json resolutions (yarn link writes them)",
  packageManager: "package.json packageManager",
  node: ".node-version",
  python: ".python-version and pyproject.toml requires-python",
  lock: "yarn.lock and uv.lock",
  tsconfig: "tsconfig.json",
  compilerOptions: "tsconfig.json",
  vite: "vite.config.ts (Vite+: fmt, lint, test)",
  fmt: "vite.config.ts and pyproject.toml [tool.ruff]",
  lint: "vite.config.ts and pyproject.toml [tool.ruff]",
  test: "vite.config.ts and pyproject.toml [tool.pytest.ini_options]",
  ruff: "pyproject.toml [tool.ruff]",
  pytest: "pyproject.toml [tool.pytest.ini_options]",
  ty: "pyproject.toml [tool.ty]",
  uv: "pyproject.toml [tool.uv]",
  members: "pyproject.toml [tool.uv.workspace]",
  rules: "code-rules.json and pkg-doctor.json",
  off: "code-rules.json and pkg-doctor.json (loose mode)",
  slurm: "the worker's Slurm config (slurm.conf), named by environments.worker.docs",
  partitions: "the worker's Slurm config; vibes.json names only the queue",
  gres: "the worker's Slurm config",
  changesets: "git history (vibes-publish, ADR 0003; .changeset/ holds only override files)",
};

/** One place `vibes.json` copies a natural home, or points at a file that is not there. */
export interface HomeFinding {
  readonly path: string;
  readonly message: string;
  readonly severity: "error" | "warning";
}

function walk(value: unknown, path: string, visit: (key: string, v: unknown, at: string) => void) {
  if (value === null || typeof value !== "object") return;
  for (const [key, child] of Object.entries(value)) {
    const at = path ? `${path}.${key}` : key;
    visit(key, child, at);
    walk(child, at, visit);
  }
}

function pointsAt(root: string, pointer: string): string {
  if (pointer.startsWith("~/")) return join(homedir(), pointer.slice(2));
  return isAbsolute(pointer) ? pointer : join(root, pointer.replace(/#.*$/, ""));
}

/**
 * Keys that copy a natural home (errors), and `docs` pointers that resolve to nothing
 * (warnings: a pointer into another repo may be on another machine).
 */
export function checkHomes(root: string, raw: unknown): HomeFinding[] {
  const out: HomeFinding[] = [];
  walk(raw, "", (key, value, at) => {
    const home = NATURAL_HOMES[key];
    // A model entry's name is not the repo's name: only a top-level `name` copies package.json.
    if (home && !(key === "name" && at !== "name"))
      out.push({
        path: at,
        message: `lives in ${home}: point at it, don't copy it`,
        severity: "error",
      });
    if (key === "docs" && typeof value === "string" && !existsSync(pointsAt(root, value)))
      out.push({
        path: at,
        message: `points at ${value}, which is not there`,
        severity: "warning",
      });
  });
  return out;
}
