/**
 * The repo layer: what holds for the repo as a whole (workspace discovery, registration, root
 * config, links to other repos' packages). pkg-doctor, the package layer, builds on it.
 */
export {
  AGE_GATE,
  fixRepoGate,
  globOf,
  npmRoutedScopes,
  repoGate,
  type RepoGate,
  routedScopes,
} from "./age-gate/index.ts";
export {
  type Brand,
  BRAND_API,
  type BrandFinding,
  type BrandLoad,
  type BrandRule,
  type BrandWorkspace,
  checkBrands,
  declaredBrands,
  type LoadedBrand,
  loadBrands,
  RELEASE_STAGES,
  type ReleasePackage,
  type ReleaseStage,
  type ReleaseStep,
} from "./brands/index.ts";
export { checkRepo, fixRepo, type RepoCheckOptions } from "./check.ts";
export { COMMANDS, main } from "./main.ts";
export {
  DEPENDENCY_RULES,
  type DependencyException,
  excepted,
  isDevContext,
  type NodeManifest,
  nodeDeclared,
  readExceptions,
  readNodeManifest,
  type Runner,
  type RunResult,
  runOffline,
  sourceFiles,
  tsImports,
} from "./deps/index.ts";
export { type Finding, formatFindings, REPO_RULES, type RepoRule } from "./finding.ts";
export {
  type FindOptions,
  findLinks,
  type Link,
  latestTag,
  link,
  type LinkResult,
  pin,
  pinMany,
  type PinOptions,
  type PinRequest,
  PROJECTS,
  readHost,
} from "./links/index.ts";
export { fixYarnrc, OWN_SCOPE, yarnrcMissing } from "./links/yarnrc.ts";
export {
  KIND_MANIFESTS,
  type KindManifest,
  packageJsonKind,
  pyprojectKind,
  readKind,
  withKind,
  withPackageJsonKind,
  withPyprojectKind,
} from "./kind.ts";
export { externalSources, normalize, pyDeclared } from "./py-declared.ts";
export { dropMembers, registerBin, registerPython, unregisterPython } from "./register.ts";
export { type CatalogEntry, readCatalog, skillFolders } from "./skills/catalog.ts";
export {
  linkSkills,
  SKILLS_DIR,
  skillsAfterPin,
  skillsStatus,
  type SkillLinkOptions,
  STANDARD_SKILLS,
} from "./skills/link.ts";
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
export {
  applyBackupScope,
  backupScope,
  backupScopeFindings,
  type BackupRunner,
  excludeRebuilt,
  tmutilRunner,
} from "./storage/backup-scope.ts";
export {
  expireStorage,
  type ExpiredItem,
  type ExpireOptions,
  type ExpireReport,
  type SkippedExpiredItem,
} from "./storage/expire.ts";
export { initWorkAssets, type InitWorkOptions } from "./storage/init.ts";
export {
  floorNote,
  readSize,
  recordSize,
  SIZE_FILE,
  sizeNote,
  type SizeRecord,
} from "./storage/size-note.ts";
export {
  worktreeLines,
  worktrees,
  type Worktree,
  type WorktreeOptions,
} from "./storage/worktrees.ts";
export {
  DEFAULT_SMALL_FILES_THRESHOLD,
  smallFilesFindings,
  type SmallFilesOptions,
} from "./storage/small-files.ts";
export { uvCacheFindings } from "./storage/uv-cache.ts";
