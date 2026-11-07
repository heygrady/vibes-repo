import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  OWNERSHIP_DOCS,
  checkBucketNames,
  checkDependencies,
  checkEntryFiles,
  checkImports,
  checkOwnership,
  checkSingleModuleFolders,
  checkSize,
  type SizeExemption,
} from "./rules/index.ts";
import { collectSources } from "./sources.ts";
import type { Violation } from "./violation.ts";
import { findWorkspaces } from "./workspaces.ts";

export const CONFIG_FILE = "code-rules.json";

/** `code-rules.json`: size exemptions (each with its reason) and where the ownership map lives. */
export interface CodeRulesConfig {
  readonly sizeExemptions: Readonly<Record<string, SizeExemption>>;
  readonly ownershipDoc?: string;
}

export function loadConfig(root: string): CodeRulesConfig {
  const path = join(root, CONFIG_FILE);
  if (!existsSync(path)) return { sizeExemptions: {} };
  const raw = JSON.parse(readFileSync(path, "utf8")) as Partial<CodeRulesConfig>;
  return { sizeExemptions: raw.sizeExemptions ?? {}, ownershipDoc: raw.ownershipDoc };
}

export function checkRepo(root: string): Violation[] {
  const workspaces = findWorkspaces(root);
  const files = collectSources(root, workspaces);
  const config = loadConfig(root);
  const candidates = config.ownershipDoc ? [config.ownershipDoc] : OWNERSHIP_DOCS;
  // No doc yet: point at AGENTS.md, where the standard keeps the map, not at a file to invent.
  const docPath =
    candidates.find((path) => existsSync(join(root, path))) ?? config.ownershipDoc ?? "AGENTS.md";
  const doc = existsSync(join(root, docPath)) ? readFileSync(join(root, docPath), "utf8") : "";
  return [
    ...checkSize(files, config.sizeExemptions),
    ...checkEntryFiles(files),
    ...checkBucketNames(files),
    ...checkSingleModuleFolders(files),
    ...checkImports(files, workspaces),
    ...checkDependencies(workspaces),
    ...checkOwnership(workspaces, doc, docPath),
  ];
}
