import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { type CodeRulesConfig, loadConfig } from "./config.ts";
import {
  OWNERSHIP_DOCS,
  checkAgentsFiles,
  checkBucketNames,
  checkDependencies,
  checkEntryFiles,
  checkImports,
  checkPyExports,
  checkMainGuard,
  checkPatterns,
  checkTestSysPath,
  checkOwnership,
  checkRootFanout,
  checkRootScripts,
  checkSingleModuleFolders,
  checkSize,
  findAgentsFiles,
  validatePatterns,
  withImportedDependencies,
} from "./rules/index.ts";
import { collectSources, gitVisible, repoFiles, type SourceFile } from "./sources.ts";
import type { Violation } from "./violation.ts";
import { findWorkspaces, type Workspace } from "./workspaces.ts";

/** Every rule's findings for the repo, before any `off` entry or baseline is applied. */
export interface Scan {
  readonly violations: Violation[];
  readonly files: readonly SourceFile[];
  readonly workspaces: readonly Workspace[];
  /** Where the ownership map is (or would be), repo-relative. */
  readonly ownershipDoc: string;
}

export function scanRepo(root: string, config: CodeRulesConfig = loadConfig(root)): Scan {
  const found = findWorkspaces(root);
  const files = collectSources(root, found);
  const workspaces = withImportedDependencies(found, files);
  const candidates = config.ownershipDoc ? [config.ownershipDoc] : OWNERSHIP_DOCS;
  // No doc yet: point at AGENTS.md, where the standard keeps the map, not at a file to invent.
  const docPath =
    candidates.find((path) => existsSync(join(root, path))) ?? config.ownershipDoc ?? "AGENTS.md";
  const doc = existsSync(join(root, docPath)) ? readFileSync(join(root, docPath), "utf8") : "";
  const visible = gitVisible(root);
  const patterns = validatePatterns(config.patterns, config.label).rules;
  const violations = [
    ...checkSize(files, config.sizeExemptions),
    ...checkEntryFiles(files),
    ...checkBucketNames(files),
    ...checkSingleModuleFolders(files),
    ...checkImports(files, workspaces),
    ...checkPyExports(root, found),
    ...checkDependencies(workspaces),
    ...checkOwnership(workspaces, doc, docPath),
    ...checkMainGuard(root, found),
    ...checkTestSysPath(files),
    ...checkAgentsFiles(root, findAgentsFiles(root, visible)),
    ...checkRootScripts(root),
    ...checkRootFanout(
      root,
      found.map((w) => w.dir),
    ),
    ...(patterns.length > 0 ? checkPatterns(root, patterns, repoFiles(root, visible)) : []),
  ];
  return { violations, files, workspaces, ownershipDoc: docPath };
}

/** Every rule's findings, as strict mode sees them. */
export function checkRepo(root: string): Violation[] {
  return scanRepo(root).violations;
}
