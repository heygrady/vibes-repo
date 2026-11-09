import type { Finding } from "../finding.ts";
import type { WorkspaceDir } from "@heygrady/repo-doctor";
import { readExceptions } from "./exceptions.ts";
import { pyLevel, tsLevel } from "./level.ts";
import { checkLocks, type Runner, runOffline } from "./locks.ts";
import { pyOrphans, tsOrphans } from "./orphans.ts";
import { installedModules } from "./py-dists.ts";

export interface DependencyOptions {
  /** Run the lock checks (default true); `false` for a caller that only edits manifests. */
  readonly locks?: boolean;
  readonly run?: Runner;
}

/**
 * The dependency-ownership warnings (`docs/dependencies.md`): wrong level, stale locks, and
 * orphans per workspace, less the calibrated exceptions in `pkg-doctor.json`.
 */
export function checkDependencies(
  root: string,
  dirs: readonly WorkspaceDir[],
  options: DependencyOptions = {},
): Finding[] {
  const { exceptions, problems } = readExceptions(root);
  const installed = installedModules(root);
  return [
    ...problems,
    ...pyLevel(root, dirs, exceptions),
    ...tsLevel(root, dirs, exceptions),
    ...(options.locks === false ? [] : checkLocks(root, options.run ?? runOffline)),
    ...dirs.flatMap((w) => {
      if (w.hasPackageJson) return tsOrphans(root, w, exceptions);
      if (w.hasPyproject && w.name) return pyOrphans(root, w, dirs, exceptions, installed);
      return [];
    }),
  ];
}
