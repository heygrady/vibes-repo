import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { section, stringValue } from "./toml.ts";

/**
 * The package kind a workspace's manifest records: `package.json` `"vibes": { "kind": ... }`, or
 * pyproject `[tool.vibes] kind = ...`. The kind is a package fact (which kinds exist, and what
 * each means, is pkg-doctor's registry); this is the one place the tools read and write it.
 */
export const KIND_MANIFESTS = ["package.json", "pyproject.toml"] as const;
export type KindManifest = (typeof KIND_MANIFESTS)[number];

/** The kind `package.json` text records, if any. */
export function packageJsonKind(text: string): string | undefined {
  if (!text) return undefined;
  const kind = (JSON.parse(text) as { vibes?: { kind?: unknown } }).vibes?.kind;
  return typeof kind === "string" ? kind : undefined;
}

/** The kind pyproject text records, if any. */
export function pyprojectKind(text: string): string | undefined {
  return stringValue(text, "tool.vibes", "kind");
}

/** The kind the workspace at `dir` records: `package.json` first, then `pyproject.toml`. */
export function readKind(root: string, dir: string): string | undefined {
  const text = (name: KindManifest): string => {
    const path = join(root, dir, name);
    return existsSync(path) ? readFileSync(path, "utf8") : "";
  };
  return packageJsonKind(text("package.json")) ?? pyprojectKind(text("pyproject.toml"));
}

/** `package.json` text with `vibes.kind` set (the `vibes` object goes last when it is new). */
export function withPackageJsonKind(text: string, kind: string): string {
  const pkg = JSON.parse(text) as { vibes?: Record<string, unknown> };
  pkg.vibes = { ...pkg.vibes, kind };
  return `${JSON.stringify(pkg, null, 2)}\n`;
}

/** pyproject text with `[tool.vibes] kind` set (the table goes last when it is new). */
export function withPyprojectKind(text: string, kind: string): string {
  const line = `kind = "${kind}"`;
  const sec = section(text, "tool.vibes");
  if (!sec) return `${text.trimEnd()}\n\n[tool.vibes]\n${line}\n`;
  const body = text.slice(sec.start, sec.end);
  const next = /^kind\s*=.*$/m.test(body)
    ? body.replace(/^kind\s*=.*$/m, line)
    : `\n${line}${body.startsWith("\n") ? body : `\n${body}`}`;
  return text.slice(0, sec.start) + next + text.slice(sec.end);
}

/** The manifest text with the kind recorded in it. */
export function withKind(manifest: KindManifest, text: string, kind: string): string {
  return manifest === "package.json"
    ? withPackageJsonKind(text, kind)
    : withPyprojectKind(text, kind);
}
