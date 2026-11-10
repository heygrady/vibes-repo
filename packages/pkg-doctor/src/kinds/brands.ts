import {
  type Brand,
  BRAND_API,
  KIND_MANIFESTS,
  type KindManifest,
  loadBrands,
} from "@heygrady/repo-doctor";
import type { Finding } from "../finding.ts";
import { BASE_KINDS, type KindRegistry, type KindSpec } from "./registry.ts";

/**
 * A brand as pkg-doctor reads it: repo-doctor's `Brand` with its kinds typed as `KindSpec`. A
 * brand author writes `export default { brandApi: 1, name, kinds, rules, release, skills }
 * satisfies PackageBrand` (docs/brands.md).
 */
export type PackageBrand = Brand<KindSpec>;

/**
 * The base kinds, registered through the same interface as any brand: the brand that ships
 * inside pkg-doctor. Its skills are the package layer's; its rules are pkg-doctor's own checks.
 */
export const BUILTIN_BRAND: PackageBrand = {
  brandApi: BRAND_API,
  name: "base",
  kinds: BASE_KINDS,
  skills: ["package-create", "package-doctor", "cli-feature"],
};

/** The repo's brands, the built-in one first, and a `brand` finding per kind left out. */
export interface PackageBrands {
  readonly brands: readonly PackageBrand[];
  readonly findings: readonly Finding[];
}

/** Why a brand's kind cannot be used, or undefined when it can. */
function kindProblem(spec: unknown): string | undefined {
  const s = spec as Partial<KindSpec> | null;
  if (typeof s !== "object" || s === null) return "is not an object";
  if (!KIND_MANIFESTS.includes(s.manifest as KindManifest))
    return `has manifest ${JSON.stringify(s.manifest)}, not one of ${KIND_MANIFESTS.join(", ")}`;
  if (typeof s.describe !== "string") return "has no describe line";
  if (s.make !== undefined && typeof s.make !== "function")
    return "has a make that is not a function";
  if (s.evidence !== undefined && typeof s.evidence !== "function")
    return "has evidence that is not a function";
  return undefined;
}

/**
 * The built-in brand and every brand `vibes.json` declares that loaded (repo-doctor reports the
 * ones that did not). A kind a brand declares badly is left out with an error, so `new` and
 * `check` never run half a kind.
 */
export function packageBrands(root: string): PackageBrands {
  const findings: Finding[] = [];
  const loaded = loadBrands(root).brands.map(({ package: pkg, brand }) => {
    const kinds: Record<string, KindSpec> = {};
    for (const [kind, spec] of Object.entries(brand.kinds ?? {})) {
      const why = kindProblem(spec);
      if (why === undefined) kinds[kind] = spec as KindSpec;
      else
        findings.push({
          rule: "brand",
          severity: "error",
          path: ".",
          key: `kind ${brand.name}/${kind}`,
          message: `brand ${pkg}: kind ${kind} ${why}, so it is left out (docs/brands.md).`,
          fixable: false,
        });
    }
    return { ...brand, kinds } as PackageBrand;
  });
  return { brands: [BUILTIN_BRAND, ...loaded], findings };
}

/**
 * The kinds the repo at `root` knows: the built-in brand's, then each declared brand's in the
 * order `vibes.json` lists them, a later one winning a name (so a brand refines a base kind).
 * Without a root, the base kinds alone.
 */
export function knownKinds(root?: string): KindRegistry {
  return root === undefined ? BASE_KINDS : mergeKinds(packageBrands(root).brands);
}

/** The brands' kinds in one registry, a later brand winning a name. */
export function mergeKinds(brands: readonly PackageBrand[]): KindRegistry {
  return Object.assign({}, ...brands.map((b) => b.kinds ?? {})) as KindRegistry;
}
