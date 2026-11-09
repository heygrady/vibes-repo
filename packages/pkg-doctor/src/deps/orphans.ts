import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import type { Finding } from "../finding.ts";
import type { RuleId } from "../layers.ts";
import {
  moduleName,
  normalize,
  pyDeclared,
  readText,
  type WorkspaceDir,
} from "@heygrady/repo-doctor";
import { nodeDeclared, readNodeManifest } from "./declared.ts";
import { excepted, type DependencyException } from "./exceptions.ts";
import { distributionsOf, installedModules } from "./py-dists.ts";
import { pyImports } from "./py-imports.ts";
import { tsImports } from "./ts-imports.ts";

const warning = (rule: RuleId, path: string, key: string, message: string): Finding => ({
  rule,
  severity: "warning",
  path,
  key,
  message,
  fixable: false,
});

/** The bins a dependency installs, read from its package.json in node_modules. */
function binsOf(root: string, dir: string, name: string): string[] {
  for (const base of [join(root, dir), root]) {
    const text = readText(base, `node_modules/${name}/package.json`);
    if (!text) continue;
    const bin = (JSON.parse(text) as { bin?: string | Record<string, string> }).bin;
    if (typeof bin === "string") return [name.replace(/^@[^/]+\//, "")];
    return Object.keys(bin ?? {});
  }
  return [];
}

/** Config files in the workspace folder (tsconfig, `*.config.*`): a dependency named there is used. */
function configText(root: string, dir: string): string {
  if (!existsSync(join(root, dir))) return "";
  return readdirSync(join(root, dir))
    .filter((f) => /^tsconfig.*\.json$|\.config\.[cm]?[jt]s$|^deno\.json$/.test(f))
    .map((f) => readText(root, `${dir}/${f}`))
    .join("\n");
}

/**
 * `dependency-unused` and `dependency-undeclared` for a TS workspace. Runtime code (`src/`)
 * must declare what it imports; tests and configs may also lean on the root's devDependencies
 * (the Vite+ tooling). A declared package counts as used when it is imported, its bin runs in a
 * script, a config names it, or it is `@types/<x>` for an imported `<x>` (Node's for builtins).
 */
export function tsOrphans(
  root: string,
  w: WorkspaceDir,
  exceptions: readonly DependencyException[],
): Finding[] {
  const pkg = readNodeManifest(root, `${w.dir}/package.json`);
  const rootDeclared = nodeDeclared(readNodeManifest(root, "package.json"));
  const declared = nodeDeclared(pkg);
  const { packages, usesNode } = tsImports(root, w.dir);
  const out: Finding[] = [];
  for (const [name, { runtime }] of packages) {
    if (name === pkg.name || declared.has(name)) continue;
    if (!runtime && rootDeclared.has(name)) continue;
    if (excepted(exceptions, "dependency-undeclared", name, w.dir)) continue;
    out.push(
      warning(
        "dependency-undeclared",
        w.dir,
        `undeclared ${name}`,
        `imports ${name}, which ${w.dir}/package.json does not declare${runtime ? "" : " (nor the root)"}: \`yarn workspace ${pkg.name ?? w.dir} add ${name}\` (toolchain dependencies.md).`,
      ),
    );
  }
  const scripts = Object.values(pkg.scripts ?? {}).join("\n");
  const config = configText(root, w.dir);
  const words = new Set(scripts.split(/[^\w@/.-]+/));
  for (const name of declared) {
    if (packages.has(name)) continue;
    const typed = /^@types\/(.+)$/.exec(name)?.[1];
    if (typed) {
      const real = typed.includes("__") ? `@${typed.replace("__", "/")}` : typed;
      if (packages.has(real) || (real === "node" && usesNode)) continue;
    }
    if (words.has(name) || binsOf(root, w.dir, name).some((b) => words.has(b))) continue;
    if (config.includes(`"${name}`)) continue;
    if (excepted(exceptions, "dependency-unused", name, w.dir)) continue;
    out.push(
      warning(
        "dependency-unused",
        w.dir,
        `unused ${name}`,
        `declares ${name}, but nothing in it imports it, runs its bin or names it in a config: remove it, or list it in pkg-doctor.json dependencies.exceptions with the reason.`,
      ),
    );
  }
  return out;
}

/** Each uv member's own module names, mapped to the member's distribution. */
function memberModules(root: string, dirs: readonly WorkspaceDir[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const d of dirs) {
    if (!d.hasPyproject || d.hasPackageJson || !d.name) continue;
    map.set(moduleName(d.name), normalize(d.name));
    const src = join(root, d.dir, "src");
    if (existsSync(src))
      for (const e of readdirSync(src, { withFileTypes: true }))
        if (e.isDirectory()) map.set(e.name, normalize(d.name));
  }
  return map;
}

/**
 * `dependency-unused` and `dependency-undeclared` for a uv member: its imports against
 * `[project].dependencies` (and extras and groups), import names mapped to distributions
 * through the installed metadata. Tests may also lean on the root's dev group (pytest).
 */
export function pyOrphans(
  root: string,
  w: WorkspaceDir,
  dirs: readonly WorkspaceDir[],
  exceptions: readonly DependencyException[],
  installed: Map<string, Set<string>> = installedModules(root),
): Finding[] {
  const own = pyDeclared(readText(root, `${w.dir}/pyproject.toml`));
  const rootDev = pyDeclared(readText(root, "pyproject.toml")).dev;
  const members = memberModules(root, dirs);
  const self = normalize(w.name ?? "");
  const declared = new Set([...own.runtime, ...own.dev]);
  const used = new Set<string>();
  const out: Finding[] = [];
  for (const [module, { runtime }] of pyImports(root, w.dir).modules) {
    const member = members.get(module);
    const dists = member ? new Set([member]) : distributionsOf(module, installed);
    if (dists.has(self)) continue;
    for (const d of dists) used.add(d);
    if ([...dists].some((d) => declared.has(d))) continue;
    if (!runtime && [...dists].some((d) => rootDev.has(d))) continue;
    const dist = [...dists][0] ?? module;
    if (excepted(exceptions, "dependency-undeclared", dist, w.dir)) continue;
    out.push(
      warning(
        "dependency-undeclared",
        w.dir,
        `undeclared ${dist}`,
        `imports ${module} (${[...dists].join(" or ")}), which ${w.dir}/pyproject.toml does not declare: \`uv add --package ${w.name} ${dist}\` (toolchain dependencies.md).`,
      ),
    );
  }
  for (const dist of declared) {
    if (used.has(dist) || dist === self) continue;
    if (excepted(exceptions, "dependency-unused", dist, w.dir)) continue;
    out.push(
      warning(
        "dependency-unused",
        w.dir,
        `unused ${dist}`,
        `declares ${dist}, but nothing in it imports it: \`uv remove --package ${w.name} ${dist}\`, or list it in pkg-doctor.json dependencies.exceptions with the reason.`,
      ),
    );
  }
  return out;
}
