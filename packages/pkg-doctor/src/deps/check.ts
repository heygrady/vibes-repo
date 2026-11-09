import type { Finding } from "../finding.ts";
import { readExceptions, type WorkspaceDir } from "@heygrady/repo-doctor";
import { pyOrphans, tsOrphans } from "./orphans.ts";
import { installedModules } from "./py-dists.ts";

/**
 * The package layer's dependency warnings (`docs/dependencies.md`): orphans per workspace, less
 * the calibrated exceptions in `pkg-doctor.json`. The level and lock checks, and the
 * exceptions' own shape, are repo-doctor's.
 */
export function checkDependencies(root: string, dirs: readonly WorkspaceDir[]): Finding[] {
  const { exceptions } = readExceptions(root);
  const installed = installedModules(root);
  return dirs.flatMap((w) => {
    if (w.hasPackageJson) return tsOrphans(root, w, exceptions);
    if (w.hasPyproject && w.name) return pyOrphans(root, w, dirs, exceptions, installed);
    return [];
  });
}
