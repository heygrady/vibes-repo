import type { Finding } from "../finding.ts";
import type { WorkspaceDir } from "../workspaces.ts";

/** Every workspace folder has exactly one manifest: package.json or pyproject.toml. */
export function checkManifests(dirs: readonly WorkspaceDir[]): Finding[] {
  return dirs.flatMap((w): Finding[] => {
    if (!w.hasPackageJson && !w.hasPyproject)
      return [
        {
          rule: "manifest",
          severity: "error",
          path: w.dir,
          message:
            "no package.json or pyproject.toml: tools see a folder, not a workspace. Add one; a folder of Python scripts can start as a virtual uv member ([tool.uv] package = false; package-doctor skill, migrations).",
          fixable: false,
        },
      ];
    if (w.hasPackageJson && w.hasPyproject)
      return [
        {
          rule: "manifest",
          severity: "error",
          path: w.dir,
          message: "both package.json and pyproject.toml: a workspace is node or Python, not both.",
          fixable: false,
        },
      ];
    return [];
  });
}
