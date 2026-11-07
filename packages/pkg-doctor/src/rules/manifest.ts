import type { Finding } from "../finding.ts";
import type { WorkspaceDir } from "../workspaces.ts";

/**
 * Every workspace folder is TS or Python: package.json (with or without a deno.json beside it),
 * deno.json alone (a Deno member), or pyproject.toml.
 */
export function checkManifests(dirs: readonly WorkspaceDir[]): Finding[] {
  return dirs.flatMap((w): Finding[] => {
    if (!w.hasPackageJson && !w.hasPyproject && !w.hasDenoJson)
      return [
        {
          rule: "manifest",
          severity: "error",
          path: w.dir,
          message:
            "no package.json, pyproject.toml or deno.json: tools see a folder, not a workspace. Add one; a folder of Python scripts can start as a virtual uv member ([tool.uv] package = false; package-doctor skill, migrations).",
          fixable: false,
        },
      ];
    if (w.hasPyproject && (w.hasPackageJson || w.hasDenoJson))
      return [
        {
          rule: "manifest",
          severity: "error",
          path: w.dir,
          message: `both ${w.hasPackageJson ? "package.json" : "deno.json"} and pyproject.toml: a workspace is TS or Python, not both.`,
          fixable: false,
        },
      ];
    return [];
  });
}
