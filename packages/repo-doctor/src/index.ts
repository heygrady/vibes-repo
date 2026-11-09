/**
 * The repo layer: what holds for the repo as a whole (workspace discovery, registration, root
 * config). pkg-doctor, the package layer, builds on it.
 */
export { dropMembers, registerBin, registerPython, unregisterPython } from "./register.ts";
export {
  appendArrayItem,
  formatArray,
  removeArrayItems,
  requirementName,
  section,
  sectionText,
  type Span,
  stringArray,
  stringValue,
  tableKeys,
} from "./toml.ts";
export {
  findWorkspaceDirs,
  isDenoOnly,
  manifestsOf,
  missingFolders,
  moduleName,
  readText,
  WORKSPACE_ROOTS,
  type WorkspaceDir,
} from "./workspaces.ts";
