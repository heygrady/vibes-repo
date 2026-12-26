import { existsSync } from "node:fs";
import { join } from "node:path";
import {
  checkLocks,
  pyLevel,
  readExceptions,
  type Runner,
  runOffline,
  tsLevel,
  checkWheels,
} from "./deps/index.ts";
import { fixRepoGate } from "./age-gate/index.ts";
import { checkBrands } from "./brands/index.ts";
import type { Finding } from "./finding.ts";
import { fixYarnrc } from "./links/yarnrc.ts";
import { dropMembers, registerPython } from "./register.ts";
import {
  checkAgeGate,
  checkChangesets,
  checkCiWorkflow,
  checkCommitted,
  checkFolderNames,
  checkHooks,
  checkLinks,
  checkSkillLinks,
  checkManifests,
  checkMembers,
  checkRegistration,
  checkRepoDoctorDep,
  checkVibesConfig,
  checkYarnrc,
  fixInternalDeps,
  fixRepoDoctorDep,
} from "./rules/index.ts";
import { findWorkspaceDirs, type WorkspaceDir } from "./workspaces.ts";

export interface RepoCheckOptions {
  /** Run the lock checks (default true); `false` for a caller that only edits manifests. */
  readonly locks?: boolean;
  readonly run?: Runner;
  /** The workspaces, when the caller has read them already. */
  readonly dirs?: readonly WorkspaceDir[];
}

/**
 * The repo layer's findings for the repo at `root`: manifests and folder names, registration,
 * membership, links, skill links, repo-doctor as a root dependency, `vibes.json` and its declared brands, hooks, the old changesets layout, `.yarnrc.yml` (its scope
 * and the age gate), what may be committed, the
 * dependency exceptions' shape, root dependency level and stale locks. pkg-doctor's check adds the package layer's.
 */
export function checkRepo(root: string, options: RepoCheckOptions = {}): Finding[] {
  const dirs = options.dirs ?? findWorkspaceDirs(root);
  const { exceptions, problems } = readExceptions(root);
  return [
    ...checkManifests(dirs),
    ...checkFolderNames(dirs),
    ...checkRegistration(root, dirs),
    ...checkMembers(root, dirs),
    ...checkLinks(root),
    ...checkSkillLinks(root),
    ...checkRepoDoctorDep(root, dirs),
    ...checkVibesConfig(root),
    ...checkBrands(root),
    ...checkHooks(root),
    ...checkChangesets(root),
    ...checkCiWorkflow(root),
    ...checkYarnrc(root),
    ...checkAgeGate(root),
    ...checkCommitted(root),
    ...problems,
    ...pyLevel(root, dirs, exceptions),
    ...tsLevel(root, dirs, exceptions),
    ...checkWheels(root),
    ...(options.locks === false ? [] : checkLocks(root, options.run ?? runOffline)),
  ];
}

/**
 * Apply the repo layer's fixes for `findings` (already chosen by the caller; other rules are
 * left to it): uv registration (member, root dependency and source as one), `workspace:*` for
 * internal dependencies, `.yarnrc.yml`'s scope and age gate, and repo-doctor as a root dependency. A uv
 * member whose pyproject is gone is dropped instead.
 */
export function fixRepo(root: string, findings: readonly Finding<string>[]): void {
  const dirs = findWorkspaceDirs(root);
  const byDir = new Map(dirs.map((d) => [d.dir, d]));
  const stale: string[] = [];
  for (const f of findings) {
    const w = byDir.get(f.path);
    if (f.rule.startsWith("uv-")) {
      if (!existsSync(join(root, f.path, "pyproject.toml"))) stale.push(f.path);
      else if (w?.name) registerPython(root, f.path, w.name);
    } else if (f.rule === "node-internal-dep") fixInternalDeps(root, f.path, dirs);
    else if (f.rule === "yarn-github-scope") fixYarnrc(root);
    else if (f.rule === "age-gate" && (f.key === "exempt" || f.key === "gate"))
      fixRepoGate(root, [f.key]);
    else if (f.rule === "repo-doctor-missing") fixRepoDoctorDep(root, dirs);
  }
  dropMembers(root, stale);
}
