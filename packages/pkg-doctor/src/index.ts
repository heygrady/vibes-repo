export { checkWorkspaces } from "./check.ts";
export { checkDependencies } from "./deps/index.ts";
export {
  createWorkspace,
  isPackageKind,
  type PackageKind,
  planWorkspace,
  TEMPLATES,
  type WorkspacePlan,
} from "./create.ts";
export { evidenceOf, type Inference, inferKind, kindManifest } from "./kinds/infer.ts";
export {
  BASE_KINDS,
  type Evidence,
  type KindRegistry,
  type KindSpec,
  makeableKinds,
} from "./kinds/registry.ts";
export {
  BUILTIN_BRAND,
  knownKinds,
  type PackageBrand,
  type PackageBrands,
  packageBrands,
} from "./kinds/brands.ts";
export type {
  BrandFinding,
  BrandRule,
  BrandWorkspace,
  ReleasePackage,
  ReleaseStage,
  ReleaseStep,
} from "@heygrady/repo-doctor";
export type { PlannedFile, TemplateContext } from "./templates/context.ts";
export type { Finding } from "./finding.ts";
export {
  type BrandRuleId,
  type Layer,
  LAYERS,
  layerOf,
  PACKAGE_RULES,
  type RuleId,
} from "./layers.ts";
export { fixWorkspaces } from "./fix.ts";
export {
  BASELINE_FILE,
  baseline,
  CONFIG_FILE,
  type Loose,
  looseCheck,
  RULES,
  rulesFor,
  summaryLine,
} from "./loose.ts";
export { namePrefix } from "./names.ts";
export { checkDeno, checkKind, checkNode, checkPython } from "./rules/index.ts";
export { brandRuleIds, checkBrandRules } from "./rules/brand.ts";
