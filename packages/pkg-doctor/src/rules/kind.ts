import type { WorkspaceDir } from "@heygrady/repo-doctor";
import type { Finding } from "../finding.ts";
import { evidenceOf, inferKind, kindManifest } from "../kinds/infer.ts";
import type { KindRegistry } from "../kinds/registry.ts";

const WHERE = {
  "package.json": 'package.json `"vibes": { "kind": ... }`',
  "pyproject.toml": "pyproject `[tool.vibes] kind = ...`",
} as const;

/**
 * `kind`, a warning: the workspace's manifest records its package kind, one the repo knows, in
 * the manifest that kind lives in. A missing kind is fixable when the evidence names exactly one
 * (`fix` records it); an unknown one is only a warning, naming the declared brands, since a brand
 * the repo declares later may supply it. A workspace with both manifests, neither, or only `deno.json` is skipped: its
 * `manifest` or `deno-only` finding comes first.
 */
export function checkKind(
  root: string,
  w: WorkspaceDir,
  registry: KindRegistry,
  brands: readonly string[] = [],
): Finding[] {
  const manifest = kindManifest(w);
  if (!manifest) return [];
  const warn = (key: string, message: string, fixable = false): Finding[] => [
    { rule: "kind", severity: "warning", path: w.dir, message, fixable, key },
  ];
  const fitting = Object.keys(registry).filter((k) => registry[k]?.manifest === manifest);
  if (w.kind === undefined) {
    const { inferred, candidates } = inferKind(evidenceOf(root, w, manifest), registry);
    if (inferred)
      return warn(
        "missing",
        `no package kind recorded; the evidence says ${inferred} (${WHERE[manifest]}).`,
        true,
      );
    const why =
      candidates.length > 0
        ? `the evidence fits ${candidates.join(", ")}`
        : "the evidence fits no kind";
    return warn(
      "missing",
      `no package kind recorded, and ${why}: record one of ${fitting.join(", ")} in ${WHERE[manifest]} (package-doctor skill).`,
    );
  }
  const spec = registry[w.kind];
  if (!spec) {
    const declared =
      brands.length > 0
        ? `none of the brands vibes.json declares (${brands.join(", ")}) supplies it`
        : 'vibes.json declares no brands ("brands") to supply it';
    return warn(
      "unknown",
      `kind "${w.kind}" is not a base kind, and ${declared}; the kinds it knows for ${manifest}: ${fitting.join(", ")}.`,
    );
  }
  if (spec.manifest !== manifest)
    return warn(
      "manifest",
      `kind "${w.kind}" belongs in a ${spec.manifest}, but this workspace's manifest is ${manifest}.`,
    );
  return [];
}

/** The kind `fix` records for a workspace, when the evidence names exactly one. */
export function inferredKind(
  root: string,
  w: WorkspaceDir,
  registry: KindRegistry,
): string | undefined {
  const manifest = kindManifest(w);
  return manifest && w.kind === undefined
    ? inferKind(evidenceOf(root, w, manifest), registry).inferred
    : undefined;
}
