import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { findWorkspaceDirs } from "@heygrady/repo-doctor";
import { isContentKind } from "./policy.ts";

/** A workspace with a version: a node package or a uv member. */
export interface Versioned {
  /** Repo-relative folder, e.g. `packages/block-store`. */
  readonly dir: string;
  /** The folder name: the commit scope and the tag prefix (`block-store@0.1.0`). */
  readonly folder: string;
  /** The manifest's name: what a changeset file names (`@heygrady/git-hooks`, `block-store`). */
  readonly name: string;
  readonly kind: "node" | "python";
  /** Repo-relative manifest path. */
  readonly manifest: string;
  readonly version: string;
  /** A content package (`"vibes": { "kind": "skills" }`, policy.ts `CONTENT_KINDS`): docs bump it. */
  readonly content?: boolean;
}

const NODE_VERSION = /("version"\s*:\s*")([^"]*)(")/;
const PY_VERSION = /^(version\s*=\s*")([^"]*)(")/m;

/**
 * Every workspace whose manifest has a plain version: the folders under apps/, packages/ and
 * tools/, and any the root names by path (such as `skills`), as repo-doctor finds them.
 */
export function findPackages(root: string): Versioned[] {
  return findWorkspaceDirs(root).flatMap(({ dir }) => {
    const pkg = readPackage(root, dir, basename(dir));
    return pkg ? [pkg] : [];
  });
}

function readPackage(root: string, dir: string, folder: string): Versioned | undefined {
  const json = `${dir}/package.json`;
  if (existsSync(join(root, json))) {
    const pkg = JSON.parse(readFileSync(join(root, json), "utf8")) as Record<string, unknown>;
    if (typeof pkg.name !== "string" || typeof pkg.version !== "string") return undefined;
    const content = isContentKind((pkg.vibes as { kind?: unknown } | undefined)?.kind);
    return {
      dir,
      folder,
      name: pkg.name,
      kind: "node",
      manifest: json,
      version: pkg.version,
      ...(content ? { content } : {}),
    };
  }
  const toml = `${dir}/pyproject.toml`;
  if (!existsSync(join(root, toml))) return undefined;
  const project = projectTable(readFileSync(join(root, toml), "utf8"));
  const name = /^name\s*=\s*"([^"]*)"/m.exec(project)?.[1];
  const version = PY_VERSION.exec(project)?.[2];
  // `dynamic = ["version"]` has no version line: its version comes from elsewhere.
  if (!name || !version) return undefined;
  return { dir, folder, name, kind: "python", manifest: toml, version };
}

/** The `[project]` table's body. */
function projectTable(toml: string): string {
  const header = /^\[project\][ \t]*$/m.exec(toml);
  if (!header) return "";
  const rest = toml.slice(header.index + header[0].length);
  const next = /^\[/m.exec(rest);
  return next ? rest.slice(0, next.index) : rest;
}

/** The version in a manifest's text (package.json or pyproject.toml), if any. */
export function versionIn(kind: Versioned["kind"], text: string): string | undefined {
  return kind === "node" ? NODE_VERSION.exec(text)?.[2] : PY_VERSION.exec(projectTable(text))?.[2];
}

/** A node package's `deno.json`, when it has a version of its own to keep in step. */
export function denoManifest(root: string, pkg: Versioned): string | undefined {
  const path = `${pkg.dir}/deno.json`;
  if (pkg.kind !== "node" || !existsSync(join(root, path))) return undefined;
  return NODE_VERSION.test(readFileSync(join(root, path), "utf8")) ? path : undefined;
}

/** Rewrite the manifest's version in place (and deno.json's), leaving every other byte alone. */
export function writeVersion(root: string, pkg: Versioned, version: string): void {
  const path = join(root, pkg.manifest);
  const text = readFileSync(path, "utf8");
  if (pkg.kind === "node") {
    writeFileSync(path, text.replace(NODE_VERSION, `$1${version}$3`));
    const deno = denoManifest(root, pkg);
    if (deno) {
      const denoText = readFileSync(join(root, deno), "utf8");
      writeFileSync(join(root, deno), denoText.replace(NODE_VERSION, `$1${version}$3`));
    }
    return;
  }
  const header = /^\[project\][ \t]*$/m.exec(text);
  const start = header ? header.index : 0;
  writeFileSync(
    path,
    text.slice(0, start) + text.slice(start).replace(PY_VERSION, `$1${version}$3`),
  );
}
