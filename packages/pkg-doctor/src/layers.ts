import { REPO_RULES, type RepoRule } from "@heygrady/repo-doctor";

/** The package layer's rules: one workspace's own shape. The repo layer's are repo-doctor's. */
export const PACKAGE_RULES = [
  "node-name",
  "node-esm",
  "node-exports",
  "node-entry",
  "bin-entry",
  "deno-only",
  "python-name",
  "python-layout",
  "python-build",
  "python-requires",
  "tests-layout",
  "tests",
  "readme",
  "docs",
  "publish",
  "slow-script",
  "e2e-script",
  "dependency-unused",
  "dependency-undeclared",
  "skills-catalog",
  "kind",
] as const;

/** A rule a brand adds, reported as `<brand>/<rule>` (docs/brands.md). */
export type BrandRuleId = `${string}/${string}`;
export type RuleId = RepoRule | (typeof PACKAGE_RULES)[number] | BrandRuleId;
export type Layer = "repo" | "package" | "brand";

/**
 * Every rule pkg-doctor reports, tagged with the layer that owns it: `repo` (the workspace as a
 * whole: registration, root config, locks, links, storage; repo-doctor runs them) or `package`
 * (one workspace's own shape). A brand's rules are tagged `brand` (`layerOf`).
 */
export const LAYERS = Object.fromEntries([
  ...REPO_RULES.map((rule) => [rule, "repo"]),
  ...PACKAGE_RULES.map((rule) => [rule, "package"]),
]) as Readonly<Record<Exclude<RuleId, BrandRuleId>, Layer>>;

/** The layer a rule belongs to: a namespaced rule (`<brand>/<rule>`) is its brand's. */
export function layerOf(rule: RuleId): Layer {
  return rule.includes("/") ? "brand" : LAYERS[rule as Exclude<RuleId, BrandRuleId>];
}
