import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, normalize, relative, resolve } from "node:path";
import type { Ecosystem, Versioned } from "./types.ts";

const VERSION = /^(version\s*=\s*")([^"]*)(")/m;
const PACKAGE_HEADER = /^\[package\][ \t]*$/m;
const DEPS_HEADER = /^\[dependencies\][ \t]*$/m;

/** Extract one TOML table's body up to the next `[table]` header. */
function tableBody(toml: string, headerRe: RegExp): string {
  const header = headerRe.exec(toml);
  if (!header) return "";
  const rest = toml.slice(header.index + header[0].length);
  const next = /^\[/m.exec(rest);
  return next ? rest.slice(0, next.index) : rest;
}

/** Parse intra-workspace `path = "..."` dependencies from `[dependencies]`. */
export function cargoPathDeps(
  root: string,
  pkgDir: string,
  toml: string,
  byDir: ReadonlyMap<string, string>,
): string[] {
  const body = tableBody(toml, DEPS_HEADER);
  if (!body) return [];
  const deps = new Set<string>();
  const pathRe = /path\s*=\s*"([^"]+)"/g;
  for (const match of body.matchAll(pathRe)) {
    const rel = match[1];
    if (!rel) continue;
    const abs = resolve(root, pkgDir, rel);
    const repoRel = normalize(relative(root, abs)).replaceAll("\\", "/");
    const name = byDir.get(repoRel);
    if (name) deps.add(name);
  }
  return [...deps];
}

function cargoLock(root: string): boolean {
  for (const args of [
    ["update", "--workspace", "--offline"],
    ["update", "--workspace"],
  ]) {
    if (spawnSync("cargo", args, { cwd: root, stdio: "ignore" }).status === 0) return true;
  }
  return false;
}

function verifyCargo(
  root: string,
  pkgs: readonly Versioned[],
  say?: (line: string) => void,
): string[] {
  if (pkgs.length === 0) return [];
  const probe = spawnSync("cargo", ["--version"], { cwd: root, stdio: "ignore" });
  if (probe.status !== 0) {
    say?.("verify (cargo): no-op: cargo not installed");
    return [];
  }
  const done = spawnSync("cargo", ["check", "--workspace"], {
    cwd: root,
    encoding: "utf8",
    timeout: 120_000,
  });
  if (done.status !== 0) {
    const why = done.error ? done.error.message : `${done.stdout ?? ""}${done.stderr ?? ""}`.trim();
    return [`cargo check --workspace failed: ${why}`];
  }
  say?.(`verify (cargo): run (checked ${pkgs.length} crate(s))`);
  return [];
}

/** Cargo workspaces: `Cargo.toml`'s `[package]` version, `path` deps, and `Cargo.lock`. */
export const cargo: Ecosystem = {
  kind: "cargo",
  find(root, dir, folder) {
    const toml = `${dir}/Cargo.toml`;
    if (!existsSync(join(root, toml))) return undefined;
    const pkg = tableBody(readFileSync(join(root, toml), "utf8"), PACKAGE_HEADER);
    const name = /^name\s*=\s*"([^"]*)"/m.exec(pkg)?.[1];
    const version = VERSION.exec(pkg)?.[2];
    // `version.workspace = true` inherits from root Cargo.toml: skip per-crate version line.
    if (!name || !version) return undefined;
    return { dir, folder, name, kind: "cargo", manifest: toml, version };
  },
  versionIn: (text) => VERSION.exec(tableBody(text, PACKAGE_HEADER))?.[2],
  versionLine: "^version",
  write(root, pkg, version) {
    const path = join(root, pkg.manifest);
    const text = readFileSync(path, "utf8");
    const header = PACKAGE_HEADER.exec(text);
    const start = header ? header.index : 0;
    writeFileSync(
      path,
      text.slice(0, start) + text.slice(start).replace(VERSION, `$1${version}$3`),
    );
    return [];
  },
  extraFiles: () => [],
  dependencies(root, pkg, all) {
    const byDir = new Map(all.filter((p) => p.kind === "cargo").map((p) => [p.dir, p.name]));
    const text = existsSync(join(root, pkg.manifest))
      ? readFileSync(join(root, pkg.manifest), "utf8")
      : "";
    const deps = cargoPathDeps(root, pkg.dir, text, byDir).filter((n) => n !== pkg.name);
    const pkgTable = tableBody(text, PACKAGE_HEADER);
    const isPrivate = /^publish\s*=\s*false\b/m.test(pkgTable);
    return { name: pkg.name, version: pkg.version, private: isPrivate, deps };
  },
  lockfile: { path: "Cargo.lock", refresh: cargoLock, retry: "cargo update --workspace" },
  verify: verifyCargo,
};
