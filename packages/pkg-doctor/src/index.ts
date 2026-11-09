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
  knownKinds,
  makeableKinds,
} from "./kinds/registry.ts";
export type { PlannedFile, TemplateContext } from "./templates/context.ts";
export type { Finding } from "./finding.ts";
export { type Layer, LAYERS, PACKAGE_RULES, type RuleId } from "./layers.ts";
export { fixWorkspaces } from "./fix.ts";
export {
  BASELINE_FILE,
  baseline,
  CONFIG_FILE,
  type Loose,
  looseCheck,
  RULES,
  summaryLine,
} from "./loose.ts";
export { namePrefix } from "./names.ts";
export { checkDeno, checkKind, checkNode, checkPython } from "./rules/index.ts";
