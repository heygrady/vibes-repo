import { createRequire } from "node:module";
import { join } from "node:path";
import { vibesConfigOrUndefined } from "@heygrady/vibes-config";
import type { Finding } from "../finding.ts";
import { BRAND_API, type Brand } from "./api.ts";

/** A brand that loaded: the package `vibes.json` names and its default export. */
export interface LoadedBrand {
  readonly package: string;
  readonly brand: Brand;
}

/** The declared brands that loaded, and a `brand` finding for each that did not. */
export interface BrandLoad {
  readonly brands: readonly LoadedBrand[];
  readonly findings: readonly Finding[];
}

const NAME = /^[a-z][a-z0-9-]*$/;

/** The brands `vibes.json` declares, by package name (none when it is missing or off its schema). */
export function declaredBrands(root: string): readonly string[] {
  return vibesConfigOrUndefined(root)?.brands ?? [];
}

function problem(pkg: string, key: string, message: string): Finding {
  return {
    rule: "brand",
    severity: "error",
    path: ".",
    key: `${key} ${pkg}`,
    message,
    fixable: false,
  };
}

/** Why `value` is not a brand these tools can use, or undefined when it is one. */
function refusal(pkg: string, value: unknown): Finding | undefined {
  const b = value as Partial<Brand> | null;
  if (typeof b !== "object" || b === null || typeof b.brandApi !== "number")
    return problem(
      pkg,
      "invalid",
      `brand ${pkg}: its default export has no brandApi number, so it is not a brand (pkg-doctor docs/brands.md).`,
    );
  if (b.brandApi > BRAND_API)
    return problem(
      pkg,
      "api",
      `brand ${pkg} is built for brand API ${b.brandApi}; these tools speak ${BRAND_API}. Update them (repo-doctor pin --latest) or pin an older ${pkg}.`,
    );
  if (b.brandApi < 1 || !Number.isInteger(b.brandApi))
    return problem(
      pkg,
      "invalid",
      `brand ${pkg}: brandApi ${b.brandApi} is not a brand API version.`,
    );
  if (typeof b.name !== "string" || !NAME.test(b.name) || b.name === "base")
    return problem(
      pkg,
      "invalid",
      `brand ${pkg}: its name must be short lowercase words joined by "-" (and not "base"), not ${JSON.stringify(b.name)}.`,
    );
  if (b.rules !== undefined && !Array.isArray(b.rules))
    return problem(pkg, "invalid", `brand ${pkg}: rules must be a list.`);
  if (b.release !== undefined && typeof b.release !== "function")
    return problem(
      pkg,
      "invalid",
      `brand ${pkg}: release must be a function (pkg, stage) => step.`,
    );
  return undefined;
}

/**
 * Load the brands `vibes.json` declares, as installed packages resolved from the repo root, so
 * pinning and linking work as for any tool. Every one that is not installed, does not load, is
 * not a brand or is built for a newer brand API is an error finding (rule `brand`) and is left
 * out: a declared brand is relied on, so skipping it quietly would pass a check that never ran
 * its rules, or a release that never ran its steps.
 */
export function loadBrands(root: string): BrandLoad {
  const require = createRequire(join(root, "package.json"));
  const brands: LoadedBrand[] = [];
  const findings: Finding[] = [];
  const seen = new Map<string, string>();
  for (const pkg of declaredBrands(root)) {
    try {
      require.resolve(pkg);
    } catch {
      findings.push(
        problem(
          pkg,
          "missing",
          `brand ${pkg} is declared in vibes.json but not installed: add it to the root devDependencies (pinned, or yarn link while you work on it) and run yarn.`,
        ),
      );
      continue;
    }
    let mod: { default?: unknown };
    try {
      mod = require(pkg) as { default?: unknown };
    } catch (error) {
      findings.push(
        problem(pkg, "broken", `brand ${pkg} did not load: ${(error as Error).message}`),
      );
      continue;
    }
    const value = mod.default ?? mod;
    const refused = refusal(pkg, value);
    if (refused) {
      findings.push(refused);
      continue;
    }
    const brand = value as Brand;
    const other = seen.get(brand.name);
    if (other) {
      findings.push(
        problem(
          pkg,
          "invalid",
          `brands ${other} and ${pkg} both call themselves ${brand.name}: rule ids would collide.`,
        ),
      );
      continue;
    }
    seen.set(brand.name, pkg);
    brands.push({ package: pkg, brand });
  }
  return { brands, findings };
}

/** The `brand` findings alone: the repo layer's part of `checkRepo`. */
export function checkBrands(root: string): Finding[] {
  return [...loadBrands(root).findings];
}
