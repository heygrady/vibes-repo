import { existsSync } from "node:fs";
import { join } from "node:path";
import {
  type KindManifest,
  moduleName,
  readText,
  section,
  type WorkspaceDir,
} from "@heygrady/repo-doctor";
import type { Evidence, KindRegistry } from "./registry.ts";

/**
 * The manifest that holds the workspace's kind: its only one of `package.json` and pyproject.
 * None for a workspace with both (the `manifest` rule's error comes first), with neither, or a
 * Deno member (`deno-only` comes first).
 */
export function kindManifest(w: WorkspaceDir): KindManifest | undefined {
  if (w.hasPackageJson === w.hasPyproject) return undefined;
  return w.hasPackageJson ? "package.json" : "pyproject.toml";
}

/** What `fix` sees of a workspace with one kind manifest. */
export function evidenceOf(root: string, w: WorkspaceDir, manifest: KindManifest): Evidence {
  const text = readText(root, `${w.dir}/${manifest}`);
  const python = manifest === "pyproject.toml";
  const bin = python ? false : (JSON.parse(text || "{}") as { bin?: unknown }).bin !== undefined;
  return {
    dir: w.dir,
    top: w.dir.split("/")[0] ?? "",
    manifest,
    bin,
    scripts: python && section(text, "project.scripts") !== undefined,
    ...(python && w.name ? { module: moduleName(w.name) } : {}),
    has: (path) => existsSync(join(root, w.dir, path)),
  };
}

/** The kinds the evidence points at: `inferred` when exactly one does, else the candidates. */
export interface Inference {
  readonly inferred?: string;
  /** Every kind whose evidence matched at the strongest level that matched (empty: none did). */
  readonly candidates: readonly string[];
}

/**
 * Infer a kind: the kinds of the workspace's manifest whose evidence matches, strong ones first
 * (a fallback kind counts only when no strong one matches). Exactly one is unambiguous; none, or
 * two at the same level (a model package with a CLI), is left to the owner.
 */
export function inferKind(e: Evidence, registry: KindRegistry): Inference {
  const matching = Object.entries(registry).filter(
    ([, spec]) => spec.manifest === e.manifest && spec.evidence?.(e) === true,
  );
  const strong = matching.filter(([, spec]) => !spec.fallback);
  const level = (strong.length > 0 ? strong : matching).map(([kind]) => kind);
  return level.length === 1 ? { inferred: level[0], candidates: level } : { candidates: level };
}
